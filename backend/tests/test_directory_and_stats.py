from app.routes import companies as companies_route
from app.routes import imports as imports_route
from app.routes import llps as llps_route


def test_companies_listing_and_csv_export(client, monkeypatch):
    monkeypatch.setattr(
        companies_route,
        "list_companies",
        lambda **kwargs: {
            "items": [
                {
                    "id": 1,
                    "cin": "U27900GJ2025PTC166696",
                    "company_name": "EMSGLOB TECHNOLOGIES PRIVATE LIMITED",
                    "company_status": "Active",
                    "registered_state": "Gujarat",
                }
            ],
            "pagination": {"page": kwargs["page"], "per_page": kwargs["per_page"], "total": 1, "total_pages": 1},
        },
    )
    monkeypatch.setattr(
        companies_route,
        "export_companies_csv",
        lambda **_kwargs: "CIN,Company Name\r\nU27900GJ2025PTC166696,EMSGLOB TECHNOLOGIES PRIVATE LIMITED\r\n",
    )

    res = client.get("/api/v1/companies?q=EMSGLOB&state=Gujarat")
    data = res.get_json()
    assert res.status_code == 200
    assert data["success"] is True
    assert data["pagination"]["total"] == 1

    csv_res = client.get("/api/v1/companies/export?state=Gujarat")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type
    assert "U27900GJ2025PTC166696" in csv_res.get_data(as_text=True)


def test_llps_listing_and_csv_export(client, monkeypatch):
    monkeypatch.setattr(
        llps_route,
        "list_llps",
        lambda **kwargs: {
            "items": [],
            "pagination": {"page": 1, "per_page": 20, "total": 0, "total_pages": 0},
        },
    )
    monkeypatch.setattr(llps_route, "export_llps_csv", lambda **_kwargs: "LLPIN,LLP Name\r\n")

    res = client.get("/api/v1/llps")
    assert res.status_code == 200
    assert res.get_json()["pagination"]["total"] == 0

    csv_res = client.get("/api/v1/llps/export")
    assert csv_res.status_code == 200
    assert "LLPIN,LLP Name" in csv_res.get_data(as_text=True)


def test_imports_history_and_sources_routes(client, monkeypatch):
    monkeypatch.setattr(
        imports_route,
        "list_dataset_imports",
        lambda **_kwargs: {
            "items": [{"id": 1, "dataset_name": "RoC Company Master Data", "status": "COMPLETED"}],
            "pagination": {"page": 1, "per_page": 20, "total": 1, "total_pages": 1},
        },
    )
    monkeypatch.setattr(
        imports_route,
        "get_dataset_import",
        lambda import_id: {"id": import_id, "status": "COMPLETED"} if import_id == 1 else None,
    )
    monkeypatch.setattr(
        imports_route,
        "list_data_sources",
        lambda: [{"id": 1, "source_name": "data.gov.in", "company_count": 10, "llp_count": 0}],
    )

    hist = client.get("/api/v1/imports")
    assert hist.status_code == 200
    assert hist.get_json()["items"][0]["status"] == "COMPLETED"

    detail = client.get("/api/v1/imports/1")
    assert detail.status_code == 200

    missing = client.get("/api/v1/imports/999")
    assert missing.status_code == 404

    sources = client.get("/api/v1/sources")
    assert sources.status_code == 200
    assert sources.get_json()["sources"][0]["company_count"] == 10


def test_import_preview_and_rejected_csv_download_routes(client, monkeypatch):
    monkeypatch.setattr(
        imports_route,
        "preview_uploaded_dataset",
        lambda *_args, **_kwargs: {
            "filename": "llps.csv",
            "import_type": "CSV",
            "file_size_bytes": 128,
            "total_rows": 1,
            "headers": ["LLPin", "LLP  Name", "Company District"],
            "sample_rows": [{"LLPin": "AAY-4691", "LLP  Name": "null", "Company District": "Coimbatore"}],
            "auto_mapping": {"llpin": "LLPin", "llp_name": "LLP  Name", "district": "Company District"},
            "target_fields": [{"key": "llpin", "label": "LLPIN", "required": True}],
        },
    )
    monkeypatch.setattr(
        imports_route,
        "export_import_rejected_csv",
        lambda import_id: "row_number,identifier,error\r\n2,BAD,Invalid LLPIN\r\n" if import_id == 1 else None,
    )

    import io
    preview_res = client.post(
        "/api/v1/import/preview",
        data={"file": (io.BytesIO(b"LLPin,LLP  Name\nAAY-4691,null\n"), "llps.csv"), "dataset_kind": "llp"},
        content_type="multipart/form-data",
    )
    assert preview_res.status_code == 200
    assert preview_res.get_json()["auto_mapping"]["district"] == "Company District"

    err_csv = client.get("/api/v1/imports/1/errors/export")
    assert err_csv.status_code == 200
    assert "text/csv" in err_csv.content_type
    assert "Invalid LLPIN" in err_csv.get_data(as_text=True)

    missing_csv = client.get("/api/v1/imports/999/errors/export")
    assert missing_csv.status_code == 404
