"""Comprehensive unit and lifecycle tests for durable paginated company master imports."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import threading
import time

import pytest
import requests

from app import create_app
from app.extensions import db
from app.models import Company, DataSource, DatasetImport, DatasetImportBatch
from app.services import company_import_job_service as job_service
from app.services.data_gov_client import DataGovApiError, fetch_company_master_page


def _sample_record(cin: str, name: str, status: str = "Active", paidup: str = "100000.00") -> dict:
    return {
        "CIN": cin,
        "CompanyName": name,
        "CompanyROCcode": "ROC Ahmedabad",
        "CompanyCategory": "Company limited by shares",
        "CompanySubCategory": "Non-government company",
        "CompanyClass": "Private",
        "AuthorizedCapital": "500000.00",
        "PaidupCapital": paidup,
        "CompanyRegistrationdate_date": "2020-05-12",
        "Registered_Office_Address": "100 Corporate Park, Ahmedabad",
        "Listingstatus": "Unlisted",
        "CompanyStatus": status,
        "CompanyStateCode": "Gujarat",
        "CompanyIndian/Foreign Company": "Indian",
        "nic_code": "72200",
        "CompanyIndustrialClassification": "IT Services",
    }


@pytest.fixture()
def isolated_job_app(tmp_path):
    """Create a Flask test app backed by an isolated temp SQLite database for worker thread tests."""
    db_path = tmp_path / "company_jobs_test.sqlite"
    test_app = create_app(
        "testing",
        config_overrides={
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{db_path.as_posix()}",
            "DATA_GOV_API_KEY": "TEST_SECRET_KEY_VALUE",
            "DATA_GOV_API_BASE_URL": "https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a",
            "DATA_GOV_BATCH_SIZE": 2,
            "DATA_GOV_MAX_BATCH_SIZE": 500,
            "DATA_GOV_PAGE_DELAY_SECONDS": 0.0,
            "DATA_GOV_MAX_RETRIES": 2,
            "COMPANY_BULK_IMPORT_ENABLED": True,
            "ADMIN_IMPORT_TOKEN": "unit-test-token",
        },
    )
    with test_app.app_context():
        db.create_all()
        yield test_app
        job_service.wait_for_active_company_import(timeout=5.0)
        db.session.remove()
        db.engine.dispose()


def test_data_gov_client_handles_timeout_and_backoff_without_leaking_key(app, monkeypatch):
    app.config.update(
        DATA_GOV_API_KEY="ULTRA_SECRET_KEY_XYZ",
        DATA_GOV_API_BASE_URL="https://api.data.gov.in/resource/test",
    )

    attempts = {"count": 0}

    class FakeOkResponse:
        status_code = 200
        headers = {"X-Ratelimit-Limit": "-1"}

        @staticmethod
        def json():
            return {"records": [_sample_record("U72200GJ2020PTC100001", "ALPHA SOFT PVT LTD")], "total": 1}

    def flaky_get(*_args, **_kwargs):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise requests.exceptions.Timeout("Read timed out for ?api-key=ULTRA_SECRET_KEY_XYZ")
        return FakeOkResponse()

    monkeypatch.setattr("app.services.data_gov_client.requests.get", flaky_get)

    with app.app_context():
        res = fetch_company_master_page(limit=10, offset=0, max_retries=2, timeout=5, backoff_base=0.0)
        assert attempts["count"] == 2
        assert len(res["records"]) == 1

    def always_timeout(*_args, **_kwargs):
        raise requests.exceptions.Timeout("Timeout")

    monkeypatch.setattr("app.services.data_gov_client.requests.get", always_timeout)
    with app.app_context():
        with pytest.raises(DataGovApiError) as exc_info:
            fetch_company_master_page(limit=10, offset=0, max_retries=2, timeout=5, backoff_base=0.0)
        assert exc_info.value.status_code == 504
        assert "ULTRA_SECRET_KEY_XYZ" not in str(exc_info.value)


def test_durable_paginated_import_non_destructive_upsert_and_rejected_export(isolated_job_app, monkeypatch):
    records_by_offset = {
        0: [
            _sample_record("U72200GJ2020PTC100001", "FIRST TECH PRIVATE LIMITED", paidup="200000.00"),
            {"CIN": "BAD_SHORT_CIN", "CompanyName": "INVALID ROW"},
        ],
        2: [
            _sample_record("U72200GJ2020PTC100002", "SECOND LABS PRIVATE LIMITED"),
            _sample_record("U72200GJ2020PTC100001", "FIRST TECH PRIVATE LIMITED", paidup="200000.00"),  # duplicate across pages
        ],
        4: [
            _sample_record("U72200GJ2020PTC100003", "THIRD INFRA PRIVATE LIMITED", status="", paidup=""),
        ],
    }

    with isolated_job_app.app_context():
        src = DataSource(source_name="Preexisting", source_type="MANUAL")
        db.session.add(src)
        db.session.flush()
        db.session.add(
            Company(
                cin="U72200GJ2020PTC100003",
                company_name="THIRD INFRA PRIVATE LIMITED",
                company_status="Active",  # must NOT be overwritten by incoming blank status!
                paid_up_capital=150000,
                source_id=src.id,
            )
        )
        db.session.commit()

    calls = []

    def fake_fetch(*, limit=100, offset=0, **_kwargs):
        calls.append((limit, offset))
        return {
            "records": records_by_offset.get(offset, [])[:limit],
            "count": len(records_by_offset.get(offset, [])[:limit]),
            "total": 5,
            "updated_date": "2026-10-13T09:47:32Z",
            "status": "ok",
            "elapsed_ms": 12,
        }

    monkeypatch.setattr(job_service, "fetch_company_master_page", fake_fetch)

    client = isolated_job_app.test_client()
    headers = {"X-Admin-Token": "unit-test-token"}

    start_res = client.post(
        "/api/v1/import/company-master/start",
        json={"batch_size": 2, "limit": 5, "offset": 0},
        headers=headers,
    )
    assert start_res.status_code == 202
    job_id = start_res.get_json()["job"]["id"]

    job_service.wait_for_active_company_import(job_id, timeout=5.0)

    assert calls == [(2, 0), (2, 2), (1, 4)]

    status_res = client.get(f"/api/v1/import/company-master/status?import_id={job_id}")
    assert status_res.status_code == 200
    status_data = status_res.get_json()
    job = status_data["job"]
    assert job["status"] == "PARTIAL"  # 1 invalid row among valid rows
    assert job["total_records"] == 5
    assert job["inserted_records"] == 2
    assert job["updated_records"] == 1  # Enriched missing fields on preexisting U72200GJ2020PTC100003
    assert job["skipped_records"] == 1  # Cross-page duplicate CIN skipped cleanly
    assert job["failed_records"] == 1
    assert job["current_offset"] == 5
    assert job["pages_processed"] == 3
    assert job["api_total_records"] == 5

    # Verify non-destructive preservation in DB
    with isolated_job_app.app_context():
        c3 = db.session.query(Company).filter_by(cin="U72200GJ2020PTC100003").one()
        assert c3.company_status == "Active"
        assert float(c3.paid_up_capital) == 150000.0
        assert db.session.query(DatasetImportBatch).filter_by(import_id=job_id).count() == 3

    batches_res = client.get(f"/api/v1/imports/{job_id}/batches")
    assert batches_res.status_code == 200
    assert batches_res.get_json()["pagination"]["total"] == 3

    err_csv = client.get(f"/api/v1/imports/{job_id}/errors/export")
    assert err_csv.status_code == 200
    assert "BAD_SHORT_CIN" in err_csv.get_data(as_text=True)


def test_interrupted_import_resumes_from_checkpoint_without_restarting_offset_zero(isolated_job_app, monkeypatch):
    pages = {
        0: [_sample_record("U72200GJ2020PTC200001", "PAGE ONE CORP ONE"), _sample_record("U72200GJ2020PTC200002", "PAGE ONE CORP TWO")],
        2: [_sample_record("U72200GJ2020PTC200003", "PAGE TWO CORP THREE"), _sample_record("U72200GJ2020PTC200004", "PAGE TWO CORP FOUR")],
    }
    fail_second_page = {"should_fail": True}
    seen_offsets = []

    def flaky_fetch(*, limit=100, offset=0, **_kwargs):
        seen_offsets.append(offset)
        if offset == 2 and fail_second_page["should_fail"]:
            raise DataGovApiError("Temporary 503 outage during page 2", status_code=503)
        recs = pages.get(offset, [])[:limit]
        return {"records": recs, "count": len(recs), "total": 4, "updated_date": "2026-10-13", "status": "ok"}

    monkeypatch.setattr(job_service, "fetch_company_master_page", flaky_fetch)

    client = isolated_job_app.test_client()
    headers = {"X-Admin-Token": "unit-test-token"}

    start_res = client.post(
        "/api/v1/import/company-master/start",
        json={"batch_size": 2, "limit": 4, "offset": 0},
        headers=headers,
    )
    assert start_res.status_code == 202
    job_id = start_res.get_json()["job"]["id"]
    job_service.wait_for_active_company_import(job_id, timeout=5.0)

    interrupted = client.get(f"/api/v1/import/company-master/status?import_id={job_id}").get_json()
    assert interrupted["job"]["status"] == "INTERRUPTED"
    assert interrupted["job"]["current_offset"] == 2
    assert interrupted["job"]["inserted_records"] == 2
    assert interrupted["job"]["failed_batches_count"] == 1
    assert interrupted["can_resume"] is True

    # Recover API outage and resume cleanly from saved offset 2
    fail_second_page["should_fail"] = False
    seen_offsets.clear()

    resume_res = client.post(
        "/api/v1/import/company-master/resume",
        json={"import_id": job_id},
        headers=headers,
    )
    assert resume_res.status_code == 202
    job_service.wait_for_active_company_import(job_id, timeout=5.0)

    assert seen_offsets == [2]  # Did NOT restart from offset 0!

    completed = client.get(f"/api/v1/import/company-master/status?import_id={job_id}").get_json()
    assert completed["job"]["status"] == "COMPLETED"
    assert completed["job"]["current_offset"] == 4
    assert completed["job"]["inserted_records"] == 4
    assert completed["job"]["failed_batches_count"] == 0


def test_pause_cancel_and_concurrent_job_guard_and_orphan_reconciliation(isolated_job_app, monkeypatch):
    gate = threading.Event()
    entered_page_1 = threading.Event()

    def slow_fetch(*, limit=100, offset=0, **_kwargs):
        if offset == 0:
            entered_page_1.set()
            gate.wait(timeout=4.0)
            return {
                "records": [_sample_record("U72200GJ2020PTC300001", "CONCURRENT CORP ONE")],
                "count": 1,
                "total": 2,
                "status": "ok",
            }
        return {
            "records": [_sample_record("U72200GJ2020PTC300002", "CONCURRENT CORP TWO")],
            "count": 1,
            "total": 2,
            "status": "ok",
        }

    monkeypatch.setattr(job_service, "fetch_company_master_page", slow_fetch)

    client = isolated_job_app.test_client()
    headers = {"X-Admin-Token": "unit-test-token"}

    start1 = client.post(
        "/api/v1/import/company-master/start",
        json={"batch_size": 1, "limit": 2, "offset": 0},
        headers=headers,
    )
    assert start1.status_code == 202
    job_id = start1.get_json()["job"]["id"]
    assert entered_page_1.wait(timeout=3.0)

    # Concurrent start attempt must be rejected with 409 CONFLICT
    start2 = client.post(
        "/api/v1/import/company-master/start",
        json={"batch_size": 1, "limit": 2, "offset": 0},
        headers=headers,
    )
    assert start2.status_code == 409
    assert start2.get_json()["error"] == "IMPORT_ALREADY_RUNNING"

    # Pause running job, release page 1 -> pauses cleanly at offset 1 before page 2!
    pause_res = client.post(
        "/api/v1/import/company-master/pause",
        json={"import_id": job_id},
        headers=headers,
    )
    assert pause_res.status_code == 200
    assert pause_res.get_json()["job"]["status"] in ("PAUSING", "PAUSED")

    gate.set()
    job_service.wait_for_active_company_import(job_id, timeout=5.0)

    paused_status = client.get(f"/api/v1/import/company-master/status?import_id={job_id}").get_json()
    assert paused_status["job"]["status"] == "PAUSED"
    assert paused_status["job"]["current_offset"] == 1
    assert paused_status["job"]["inserted_records"] == 1

    # Safely cancel while paused -> preserves committed batch 1
    cancel_res = client.post(
        "/api/v1/import/company-master/cancel",
        json={"import_id": job_id},
        headers=headers,
    )
    assert cancel_res.status_code == 200
    assert cancel_res.get_json()["job"]["status"] == "CANCELLED"

    # Verify orphaned job left RUNNING before backend restart automatically marks INTERRUPTED
    with isolated_job_app.app_context():
        stale = DatasetImport(
            dataset_name="Orphaned Sync",
            import_type="API",
            filename="test",
            job_mode="BACKGROUND_API",
            current_offset=200,
            batch_size=100,
            status="RUNNING",
            heartbeat_at=datetime.now(timezone.utc) - timedelta(hours=1),
        )
        db.session.add(stale)
        db.session.commit()
        stale_id = stale.id

    status_stale = client.get(f"/api/v1/import/company-master/status?import_id={stale_id}").get_json()
    assert status_stale["job"]["status"] == "INTERRUPTED"
    assert status_stale["job"]["current_offset"] == 200
    assert status_stale["can_resume"] is True


def test_retry_failed_batches_endpoint(isolated_job_app, monkeypatch):
    def ok_fetch(*, limit=100, offset=0, **_kwargs):
        return {
            "records": [_sample_record("U72200GJ2020PTC400001", "RETRIED COMPANY PVT LTD")],
            "count": 1,
            "total": 100,
            "status": "ok",
        }

    monkeypatch.setattr(job_service, "fetch_company_master_page", ok_fetch)

    with isolated_job_app.app_context():
        src = DataSource(source_name="data.gov.in", source_type="API")
        db.session.add(src)
        db.session.flush()
        job = DatasetImport(
            dataset_name="Retryable Sync",
            import_type="API",
            filename="test",
            job_mode="BACKGROUND_API",
            current_offset=50,
            batch_size=10,
            total_records=10,
            inserted_records=10,
            status="PARTIAL",
            failed_offsets=[{"offset": 40, "limit": 1, "error": "Timeout"}],
            source_id=src.id,
        )
        db.session.add(job)
        db.session.commit()
        job_id = job.id

    client = isolated_job_app.test_client()
    res = client.post(
        "/api/v1/import/company-master/retry-failed",
        json={"import_id": job_id},
        headers={"X-Admin-Token": "unit-test-token"},
    )
    assert res.status_code == 202
    job_service.wait_for_active_company_import(job_id, timeout=5.0)

    final = client.get(f"/api/v1/import/company-master/status?import_id={job_id}").get_json()
    assert final["job"]["status"] == "COMPLETED"
    assert final["job"]["failed_batches_count"] == 0
    assert final["job"]["inserted_records"] == 11


def test_bulk_cin_imports_disabled_by_default(client, app):
    assert app.config["COMPANY_BULK_IMPORT_ENABLED"] is False

    for path in (
        "/api/v1/import/company-master",
        "/api/v1/import/company-master/start",
        "/api/v1/import/company-master/resume",
        "/api/v1/import/company-master/retry-failed",
    ):
        res = client.post(path, json={"limit": 10})
        assert res.status_code == 403
        assert res.get_json()["error"] == "BULK_CIN_IMPORT_DISABLED"

