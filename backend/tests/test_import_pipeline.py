from datetime import date
from decimal import Decimal
import io

from openpyxl import Workbook
import pytest
from werkzeug.datastructures import FileStorage

from app.routes import imports as imports_route
from app.services.company_import_service import normalize_company_record
from app.services.data_gov_client import DataGovApiError, fetch_company_master_page, sanitize_secret
from app.services.file_parser import (
    FileParseError,
    apply_column_mapping,
    detect_auto_mapping,
    parse_uploaded_dataset,
    preview_uploaded_dataset,
)
from app.services.llp_import_service import normalize_llp_record


def test_normalize_company_record_all_16_data_gov_fields():
    raw = {
        "CIN": " u27900gj2025ptc166696 ",
        "CompanyName": "EMSGLOB TECHNOLOGIES PRIVATE LIMITED",
        "CompanyROCcode": "ROC Ahmedabad",
        "CompanyCategory": "Company limited by shares",
        "CompanySubCategory": "Non-government company",
        "CompanyClass": "Private",
        "AuthorizedCapital": "500000.00",
        "PaidupCapital": "500000.00",
        "CompanyRegistrationdate_date": "2025-08-26",
        "Registered_Office_Address": "123 Industrial Area, Ahmedabad",
        "Listingstatus": "Unlisted",
        "CompanyStatus": "Active",
        "CompanyStateCode": "gujarat",
        "CompanyIndian/Foreign Company": "91",
        "nic_code": "NA",
        "CompanyIndustrialClassification": "Manufacturing",
    }

    normalized, err = normalize_company_record(raw)
    assert err is None
    assert normalized["cin"] == "U27900GJ2025PTC166696"
    assert normalized["state_code"] == "GJ"
    assert normalized["registered_state"] == "Gujarat"
    assert normalized["authorized_capital"] == Decimal("500000.00")
    assert normalized["paid_up_capital"] == Decimal("500000.00")
    assert normalized["incorporation_date"] == date(2025, 8, 26)
    assert normalized["registration_year"] == 2025
    assert normalized["nic_code"] == "27900"
    assert normalized["registered_office_address"] == "123 Industrial Area, Ahmedabad"


def test_normalize_company_record_rejects_malformed_rows():
    rec, err = normalize_company_record({"CIN": "SHORT", "CompanyName": "Bad Corp"})
    assert rec is None
    assert "21 characters" in err

    rec2, err2 = normalize_company_record({"CIN": "L17110MH1973PLC019786", "CompanyName": ""})
    assert rec2 is None
    assert "Missing CompanyName" in err2


def test_normalize_llp_record_valid_and_invalid():
    rec, err = normalize_llp_record(
        {
            "llpin": "aaa1234",
            "llp_name": "Alpha Advisory LLP",
            "llp_status": "Active",
            "incorporation_date": "15-04-2021",
            "state": "Karnataka",
            "roc": "ROC Bengaluru",
            "total_obligation_of_contribution": "250000",
            "number_of_partners": "3",
        }
    )
    assert err is None
    assert rec["llpin"] == "AAA-1234"
    assert rec["incorporation_date"] == date(2021, 4, 15)
    assert rec["obligation_of_contribution"] == Decimal("250000.00")
    assert rec["number_of_partners"] == 3

    bad_rec, bad_err = normalize_llp_record({"llpin": "123-ABCD", "llp_name": "Bad LLP"})
    assert bad_rec is None
    assert "LLPIN" in bad_err


def test_parse_uploaded_csv_and_xlsx_datasets():
    csv_bytes = b"\xef\xbb\xbfLLPIN,LLP Name,LLP Status\nAAA-1234,Sample LLP,Active\n"
    fs_csv = FileStorage(stream=io.BytesIO(csv_bytes), filename="llps.csv")
    name, kind, rows = parse_uploaded_dataset(fs_csv, max_bytes=1024 * 1024)
    assert name == "llps.csv"
    assert kind == "CSV"
    assert rows[0]["llpin"] == "AAA-1234"
    assert rows[0]["llp_name"] == "Sample LLP"

    wb = Workbook()
    ws = wb.active
    ws.append(["LLPIN", "LLP Name", "State"])
    ws.append(["AAB-5678", "Beta Advisors LLP", "Maharashtra"])
    xlsx_stream = io.BytesIO()
    wb.save(xlsx_stream)
    xlsx_stream.seek(0)
    fs_xlsx = FileStorage(stream=xlsx_stream, filename="llps.xlsx")
    _, kind_x, rows_x = parse_uploaded_dataset(fs_xlsx, max_bytes=1024 * 1024)
    assert kind_x == "XLSX"
    assert rows_x[0]["llpin"] == "AAB-5678"

    bad_fs = FileStorage(stream=io.BytesIO(b"hello"), filename="bad.txt")
    with pytest.raises(FileParseError):
        parse_uploaded_dataset(bad_fs, max_bytes=1024 * 1024)


def test_data_gov_client_handles_retries_and_redacts_secrets(app, monkeypatch):
    app.config["DATA_GOV_API_KEY"] = "SECRET_API_KEY_999"
    app.config["DATA_GOV_API_BASE_URL"] = "https://api.data.gov.in/resource/test"

    assert "[REDACTED]" in sanitize_secret(
        "https://api.data.gov.in/resource/test?api-key=SECRET_API_KEY_999",
        "SECRET_API_KEY_999",
    )

    class FakeResponse:
        def __init__(self, status_code, payload=None, headers=None):
            self.status_code = status_code
            self._payload = payload or {}
            self.headers = headers or {}

        def json(self):
            return self._payload

    calls = {"count": 0}

    def fake_get(*_args, **_kwargs):
        calls["count"] += 1
        if calls["count"] == 1:
            return FakeResponse(429, headers={"Retry-After": "0"})
        return FakeResponse(200, {"records": [{"CIN": "L17110MH1973PLC019786"}], "total": 1})

    monkeypatch.setattr("app.services.data_gov_client.requests.get", fake_get)

    with app.app_context():
        data = fetch_company_master_page(limit=1, offset=0, max_retries=2)
        assert len(data["records"]) == 1
        assert calls["count"] == 2

    import requests

    def fail_get(*_args, **_kwargs):
        raise requests.exceptions.ConnectionError(
            "Failed url https://example.com?api-key=SECRET_API_KEY_999"
        )

    monkeypatch.setattr("app.services.data_gov_client.requests.get", fail_get)
    with app.app_context():
        with pytest.raises(DataGovApiError) as exc_info:
            fetch_company_master_page(limit=1, offset=0, max_retries=1)
        assert "SECRET_API_KEY_999" not in str(exc_info.value)


def test_import_routes_admin_token_and_limit_validation(app, client, monkeypatch):
    app.config["ADMIN_IMPORT_TOKEN"] = "super-secret-admin-token"
    app.config["COMPANY_BULK_IMPORT_ENABLED"] = True

    unauthorized = client.post("/api/v1/import/company-master", json={"limit": 10})
    assert unauthorized.status_code == 401

    wrong_token = client.post(
        "/api/v1/import/company-master",
        json={"limit": 10},
        headers={"X-Admin-Token": "wrong"},
    )
    assert wrong_token.status_code == 401

    over_limit = client.post(
        "/api/v1/import/company-master",
        json={"limit": 101},
        headers={"X-Admin-Token": "super-secret-admin-token"},
    )
    assert over_limit.status_code == 400
    assert over_limit.get_json()["error"] == "IMPORT_LIMIT_OUT_OF_RANGE"

    monkeypatch.setattr(
        imports_route,
        "import_companies_from_api",
        lambda limit, page_size, offset: {
            "import_record": {"id": 1, "status": "COMPLETED", "total_records": limit}
        },
    )
    ok = client.post(
        "/api/v1/import/company-master",
        json={"limit": 10, "page_size": 10, "offset": 0},
        headers={"X-Admin-Token": "super-secret-admin-token"},
    )
    assert ok.status_code == 200
    assert ok.get_json()["success"] is True


def test_normalize_llp_record_handles_mca_headers_district_and_nullable_name():
    rec, err = normalize_llp_record(
        {
            "LLPin": "aay-4691",
            "LLP  Name": "null",
            "Company Registration Date": "2021-09-06",
            "Company ROC": "ROC Coimbatore",
            "Company State": "Tamil Nadu",
            "Company District": "Coimbatore",
            "Company Status": "Active",
            "Company Industrial Classification": "Business Services",
            "Company Address": "123 Race Course Road, Coimbatore",
        }
    )
    assert err is None
    assert rec["llpin"] == "AAY-4691"
    assert rec["llp_name"] is None
    assert rec["district"] == "Coimbatore"
    assert rec["roc_code"] == "ROC Coimbatore"
    assert rec["registered_state"] == "Tamil Nadu"
    assert rec["industrial_activity"] == "Business Services"


def test_preview_and_custom_column_mapping():
    csv_bytes = (
        b"Ref Code,Entity Title,Hub District\n"
        b"AAZ-9876,Coastal Traders LLP,Madurai\n"
    )
    fs = FileStorage(stream=io.BytesIO(csv_bytes), filename="custom_llps.csv")
    preview = preview_uploaded_dataset(fs, dataset_kind="llp", max_bytes=1024 * 1024)
    assert preview["total_rows"] == 1
    assert preview["headers"] == ["Ref Code", "Entity Title", "Hub District"]
    # Unrecognized headers aren't guessed; manual mapping fills the gap cleanly
    assert "district" not in preview["auto_mapping"]

    fs.stream.seek(0)
    _, _, parsed_rows = parse_uploaded_dataset(fs, max_bytes=1024 * 1024)
    mapped = apply_column_mapping(
        parsed_rows,
        {"llpin": "Ref Code", "llp_name": "Entity Title", "district": "Hub District"},
    )
    rec, err = normalize_llp_record(mapped[0])
    assert err is None
    assert rec["llpin"] == "AAZ-9876"
    assert rec["llp_name"] == "Coastal Traders LLP"
    assert rec["district"] == "Madurai"

    auto = detect_auto_mapping(["LLPin", "LLP  Name", "Company District"], "llp")
    assert auto["llpin"] == "LLPin"
    assert auto["llp_name"] == "LLP  Name"
    assert auto["district"] == "Company District"
