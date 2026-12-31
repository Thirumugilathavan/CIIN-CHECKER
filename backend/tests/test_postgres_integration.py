"""Live PostgreSQL integration verification tests (read-only + rollback-isolated writes)."""

from sqlalchemy import func
from sqlalchemy.orm import scoped_session, sessionmaker

from app import create_app
from app.extensions import db
from app.models import Company, LLP
from app.services.company_import_service import import_companies_from_rows
from app.services.llp_import_service import import_llps_from_rows


def test_live_postgres_end_to_end_read_flows():
    dev_app = create_app("development")
    client = dev_app.test_client()

    health = client.get("/api/v1/health")
    assert health.status_code == 200
    health_data = health.get_json()
    assert health_data["database"] == "connected"
    assert health_data["database_name"] == "cin_checker"

    stats = client.get("/api/v1/stats")
    assert stats.status_code == 200
    stats_data = stats.get_json()
    assert stats_data["total_companies"] >= 10
    assert stats_data["active_companies"] >= 1
    assert stats_data["total_llps"] >= 25259
    assert stats_data["active_llps"] >= 1

    listing = client.get("/api/v1/companies?per_page=5")
    assert listing.status_code == 200
    list_data = listing.get_json()
    assert len(list_data["items"]) >= 1
    real_cin = list_data["items"][0]["cin"]

    single = client.get(f"/api/v1/companies/{real_cin}")
    assert single.status_code == 200
    assert single.get_json()["database_status"] == "FOUND"

    # Non-cached CIN lookup hits live data.gov.in API without persisting into PostgreSQL
    with dev_app.app_context():
        baseline_c = db.session.query(func.count(Company.id)).scalar()
    live_non_cached = client.get("/api/v1/companies/L17110MH1973PLC019786")
    assert live_non_cached.status_code == 200
    live_data = live_non_cached.get_json()
    assert live_data["lookup_source"] == "DATA_GOV_LIVE_API"
    assert live_data["is_live_api"] is True
    assert "RELIANCE" in live_data["record"]["company_name"]
    with dev_app.app_context():
        assert db.session.query(func.count(Company.id)).scalar() == baseline_c

    # Confirm bulk CIN start is disabled by default & no worker is running
    bulk_start = client.post("/api/v1/import/company-master/start", json={"limit": 10})
    assert bulk_start.status_code == 403
    assert bulk_start.get_json()["error"] == "BULK_CIN_IMPORT_DISABLED"
    status_res = client.get("/api/v1/import/company-master/status").get_json()
    assert status_res["worker_alive"] is False
    assert status_res["bulk_import_enabled"] is False

    llp_listing = client.get("/api/v1/llps?per_page=5")
    assert llp_listing.status_code == 200
    llp_data = llp_listing.get_json()
    assert llp_data["pagination"]["total"] >= 25259
    real_llpin = llp_data["items"][0]["llpin"]

    llp_single = client.get(f"/api/v1/llps/{real_llpin}")
    assert llp_single.status_code == 200
    assert llp_single.get_json()["database_status"] == "FOUND"

    bulk = client.post(
        "/api/v1/validate",
        json={"identifiers": [real_cin, real_llpin, "ZZZ-0000", "INVALID123"]},
    )
    assert bulk.status_code == 200
    bulk_data = bulk.get_json()
    assert bulk_data["results"][0]["database_status"] == "FOUND"
    assert bulk_data["results"][1]["database_status"] == "FOUND"
    assert bulk_data["results"][2]["database_status"] == "NOT_FOUND"
    assert bulk_data["results"][3]["database_status"] == "NOT_CHECKED"

    export_comp = client.get("/api/v1/companies/export?per_page=10")
    assert export_comp.status_code == 200
    assert real_cin in export_comp.get_data(as_text=True)

    export_llp = client.get("/api/v1/llps/export?district=Coimbatore")
    assert export_llp.status_code == 200
    assert "text/csv" in export_llp.content_type

    # Explicit PostgreSQL verification for real MCA null-name record AAY-4691 vs nonexistent LLPIN
    aay_res = client.get("/api/v1/llps/AAY-4691")
    assert aay_res.status_code == 200
    aay_data = aay_res.get_json()
    assert aay_data["database_status"] == "FOUND"
    assert aay_data["verification_status"] == "NAME_UNAVAILABLE"
    assert aay_data["entity_name_missing"] is True
    assert aay_data["record"]["llpin"] == "AAY-4691"
    assert aay_data["record"]["llp_name"] is None
    assert aay_data["record"]["llp_status"] == "Active"
    assert aay_data["record"]["district"] == "Coimbatore"

    miss_res = client.get("/api/v1/llps/ZZZ-9999")
    assert miss_res.status_code == 404
    miss_data = miss_res.get_json()
    assert miss_data["database_status"] == "NOT_FOUND"
    assert miss_data["verification_status"] == "NO_MATCH"
    assert miss_data["record"] is None


def test_isolated_rollback_company_and_llp_upsert_without_modifying_real_db(monkeypatch):
    """Verify real PostgreSQL upsert, duplicate skipping, and rollback isolation."""
    dev_app = create_app("development")
    with dev_app.app_context():
        baseline_companies = db.session.query(func.count(Company.id)).scalar()
        baseline_llps = db.session.query(func.count(LLP.id)).scalar()

        with monkeypatch.context() as mp:
            conn = db.engine.connect()
            outer_tx = conn.begin()
            isolated_session = scoped_session(
                sessionmaker(bind=conn, join_transaction_mode="create_savepoint")
            )
            mp.setattr(db, "session", isolated_session)

            try:
                company_rows = [
                    {
                        "cin": "U72200KA2024PTC000001",
                        "company_name": "TEST ISOLATED COMPANY ONE",
                        "company_status": "Active",
                        "companystatecode": "karnataka",
                    },
                    {
                        "cin": "U72200KA2024PTC000001",  # duplicate in same file
                        "company_name": "TEST ISOLATED COMPANY ONE",
                    },
                    {
                        "cin": "BAD_CIN",  # invalid row
                        "company_name": "BROKEN",
                    },
                ]

                mp.setattr(isolated_session, "commit", isolated_session.flush)

                res1 = import_companies_from_rows(company_rows, filename="test.csv", import_type="CSV")
                assert res1["import_record"]["inserted_records"] == 1
                assert res1["import_record"]["skipped_records"] == 1
                assert res1["import_record"]["failed_records"] == 1

                # Second import updates existing row by CIN
                res2 = import_companies_from_rows(
                    [{"cin": "U72200KA2024PTC000001", "company_name": "UPDATED NAME", "company_status": "Dormant"}],
                    filename="test2.csv",
                    import_type="CSV",
                )
                assert res2["import_record"]["updated_records"] == 1

                llp_res = import_llps_from_rows(
                    [
                        {"llpin": "zzq9999", "llp_name": "ISOLATED LLP ONE", "llp_status": "Active", "district": "Chennai"},
                        {"llpin": "ZZQ-9999", "llp_name": "ISOLATED LLP ONE", "llp_status": "Active", "district": "Chennai"},
                        {"llpin": "BAD", "llp_name": "BAD LLP"},
                    ],
                    filename="llps.csv",
                    import_type="CSV",
                )
                assert llp_res["import_record"]["inserted_records"] == 1
                assert llp_res["import_record"]["skipped_records"] == 1
                assert llp_res["import_record"]["failed_records"] == 1

                # Re-import with blank district & status must preserve existing non-null fields and skip unchanged row
                llp_retry = import_llps_from_rows(
                    [
                        {"llpin": "ZZQ-9999", "llp_name": "ISOLATED LLP ONE", "llp_status": "", "district": ""},
                    ],
                    filename="llps-retry.csv",
                    import_type="CSV",
                )
                assert llp_retry["import_record"]["inserted_records"] == 0
                assert llp_retry["import_record"]["updated_records"] == 0
                assert llp_retry["import_record"]["skipped_records"] == 1
                saved_llp = isolated_session.query(LLP).filter_by(llpin="ZZQ-9999").one()
                assert saved_llp.district == "Chennai"
                assert saved_llp.llp_status == "Active"
            finally:
                isolated_session.remove()
                outer_tx.rollback()
                conn.close()

    # Confirm real database counts remain untouched
    with dev_app.app_context():
        assert db.session.query(func.count(Company.id)).scalar() == baseline_companies
        assert db.session.query(func.count(LLP.id)).scalar() == baseline_llps
