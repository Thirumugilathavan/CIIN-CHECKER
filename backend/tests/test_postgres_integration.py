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

    listing = client.get("/api/v1/companies?per_page=5")
    assert listing.status_code == 200
    list_data = listing.get_json()
    assert len(list_data["items"]) >= 1
    real_cin = list_data["items"][0]["cin"]

    single = client.get(f"/api/v1/companies/{real_cin}")
    assert single.status_code == 200
    assert single.get_json()["database_status"] == "FOUND"

    bulk = client.post(
        "/api/v1/validate",
        json={"identifiers": [real_cin, "AAA-1234", "INVALID123"]},
    )
    assert bulk.status_code == 200
    bulk_data = bulk.get_json()
    assert bulk_data["results"][0]["database_status"] == "FOUND"
    assert bulk_data["results"][1]["database_status"] == "NOT_FOUND"
    assert bulk_data["results"][2]["database_status"] == "NOT_CHECKED"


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
                        {"llpin": "zzq9999", "llp_name": "ISOLATED LLP ONE", "llp_status": "Active"},
                        {"llpin": "ZZQ-9999", "llp_name": "ISOLATED LLP ONE", "llp_status": "Active"},
                        {"llpin": "BAD", "llp_name": "BAD LLP"},
                    ],
                    filename="llps.csv",
                    import_type="CSV",
                )
                assert llp_res["import_record"]["inserted_records"] == 1
                assert llp_res["import_record"]["skipped_records"] == 1
                assert llp_res["import_record"]["failed_records"] == 1
            finally:
                isolated_session.remove()
                outer_tx.rollback()
                conn.close()

    # Confirm real database counts remain untouched
    with dev_app.app_context():
        assert db.session.query(func.count(Company.id)).scalar() == baseline_companies
        assert db.session.query(func.count(LLP.id)).scalar() == baseline_llps
