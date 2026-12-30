# REST API Documentation

Base URL (local development): `http://localhost:5000/api/v1`

All endpoints communicate strictly via JSON (`Content-Type: application/json`). Production error responses never expose Python stack traces or database credentials.

---

## 1. Health Check

**`GET /api/v1/health`**

Verifies Flask API availability and runs a lightweight `SELECT 1` check against PostgreSQL.

### Responses

- **200 OK** (Database connected):

```json
{
  "status": "success",
  "backend": "running",
  "database": "connected"
}
```

- **503 Service Unavailable** (PostgreSQL unreachable):

```json
{
  "status": "error",
  "backend": "running",
  "database": "disconnected",
  "message": "PostgreSQL database connection is unavailable."
}
```

---

## 2. Bulk Identifier Validation

**`POST /api/v1/validate`**

Accepts up to **500** identifiers in one request, normalizes each input, classifies it as `CIN`, `LLPIN`, or `UNKNOWN`, runs format validation, and executes batched PostgreSQL lookups for structurally valid identifiers.

### Request Body

```json
{
  "identifiers": [
    "L17110MH1973PLC019786",
    "AAA-1234",
    "INVALID123"
  ]
}
```

### Responses

- **200 OK**:

```json
{
  "success": true,
  "total": 3,
  "summary": {
    "total": 3,
    "valid_format": 2,
    "invalid_format": 1,
    "unknown_identifier": 1,
    "found_in_database": 0,
    "not_found_in_database": 2,
    "cin_count": 1,
    "llpin_count": 1
  },
  "results": [
    {
      "original_input": "L17110MH1973PLC019786",
      "normalized_identifier": "L17110MH1973PLC019786",
      "identifier_type": "CIN",
      "format_valid": true,
      "validation_status": "VALID_FORMAT",
      "database_status": "NOT_FOUND",
      "message": "No matching record found in the currently available dataset.",
      "errors": [],
      "warnings": [],
      "notes": [],
      "decoded": {
        "listing_indicator": "L",
        "listing_status_label": "Listed (encoded in CIN)",
        "industry_code": "17110",
        "industry_division_code": "17",
        "industry_division_title": "Manufacture of textiles (NIC-2004) / Paper and paper products (NIC-2008)",
        "industry_subclass_title": "Preparation and spinning of textile fibres (NIC-2004)",
        "industry_revision_note": "Pre-2014 incorporations typically reflect NIC-2004 (or NIC-1998) classifications; later MCA migrations use NIC-2008.",
        "state_code": "MH",
        "state_name": "Maharashtra",
        "roc_jurisdiction": "ROC Mumbai / ROC Pune",
        "state_is_legacy": false,
        "incorporation_year": 1973,
        "incorporation_year_era_note": null,
        "company_type_code": "PLC",
        "company_type_description": "Public Limited Company (limited by shares)",
        "company_type_category_group": "Public",
        "company_type_recognized": true,
        "registration_number": "019786"
      },
      "record": null
    }
  ]
}
```

- **400 Bad Request**:
  - `MALFORMED_JSON`: Invalid JSON syntax
  - `UNSUPPORTED_MEDIA_TYPE`: Missing `application/json` content type
  - `INVALID_PAYLOAD` / `INVALID_IDENTIFIERS_FIELD`: Missing or non-array `identifiers`
  - `BATCH_LIMIT_EXCEEDED`: More than 500 items submitted
- **413 Payload Too Large**: Request body exceeds `MAX_CONTENT_LENGTH` (default 1 MB)
- **503 Service Unavailable** (`DATABASE_UNAVAILABLE`): PostgreSQL query failed

---

## 3. Single Company Lookup

**`GET /api/v1/companies/<cin>`**

Normalizes and validates `<cin>`, then queries `companies`.

### Status Codes

- **200 OK**: Valid CIN format and matching record `FOUND` in `companies`
- **400 Bad Request**: `INVALID_FORMAT` (`database_status: "NOT_CHECKED"`)
- **404 Not Found**: Valid CIN format (`format_valid: true`), `database_status: "NOT_FOUND"`, message `"No matching record found in the currently available dataset."`
- **503 Service Unavailable**: PostgreSQL unavailable

---

## 4. Single LLP Lookup

**`GET /api/v1/llps/<llpin>`**

Normalizes and validates `<llpin>` (supporting canonical `AAA-1234` and compact `AAA1234`), then queries `llps`.

### Status Codes

- **200 OK**: Valid LLPIN format and matching record `FOUND` in `llps`
- **400 Bad Request**: `INVALID_FORMAT` (`database_status: "NOT_CHECKED"`)
- **404 Not Found**: Valid LLPIN format (`format_valid: true`), `database_status: "NOT_FOUND"`, message `"No matching record found in the currently available dataset."`
- **503 Service Unavailable**: PostgreSQL unavailable

---

## 5. Dataset Statistics

**`GET /api/v1/stats`**

Returns live table counts and dataset import metadata from PostgreSQL.

### 200 OK Example

```json
{
  "success": true,
  "total_companies": 0,
  "total_llps": 0,
  "total_records": 0,
  "data_sources": [],
  "last_import": null,
  "last_import_date": null
}
```
