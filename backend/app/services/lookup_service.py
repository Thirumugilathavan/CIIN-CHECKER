"""Database lookup service for companies and LLPs using SQLAlchemy ORM."""

from sqlalchemy import text
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models import Company, DataSource, DatasetImport, LLP

NOT_FOUND_MESSAGE = "No matching record found in the currently available dataset."
NOT_CHECKED_MESSAGE = "Database lookup skipped because identifier format is invalid or unknown."


def check_database_health() -> tuple[bool, str | None]:
    """Execute a lightweight SQL ping against PostgreSQL."""
    try:
        db.session.execute(text("SELECT 1"))
        return True, None
    except Exception as exc:  # pragma: no cover - defensive runtime guard
        return False, str(exc)


def lookup_company_by_cin(normalized_cin: str) -> dict | None:
    """Look up a single company record by normalized 21-character CIN."""
    record = (
        db.session.query(Company)
        .options(joinedload(Company.source))
        .filter(Company.cin == normalized_cin)
        .first()
    )
    return record.to_dict() if record else None


def lookup_llp_by_llpin(normalized_llpin: str) -> dict | None:
    """Look up a single LLP record by canonical or compact LLPIN."""
    compact = normalized_llpin.replace("-", "")
    candidates = list(dict.fromkeys([normalized_llpin, compact]))
    record = (
        db.session.query(LLP)
        .options(joinedload(LLP.source))
        .filter(LLP.llpin.in_(candidates))
        .first()
    )
    return record.to_dict() if record else None


def bulk_lookup_records(
    cin_identifiers: list[str],
    llpin_identifiers: list[str],
) -> tuple[dict[str, dict], dict[str, dict]]:
    """Batch-fetch matching company and LLP records in at most two IN queries."""
    companies_by_cin: dict[str, dict] = {}
    llps_by_llpin: dict[str, dict] = {}

    unique_cins = list(dict.fromkeys(c for c in cin_identifiers if c))
    if unique_cins:
        company_rows = (
            db.session.query(Company)
            .options(joinedload(Company.source))
            .filter(Company.cin.in_(unique_cins))
            .all()
        )
        for row in company_rows:
            companies_by_cin[row.cin.upper()] = row.to_dict()

    unique_llpin_variants: list[str] = []
    for llpin in llpin_identifiers:
        if not llpin:
            continue
        unique_llpin_variants.append(llpin)
        compact = llpin.replace("-", "")
        if compact != llpin:
            unique_llpin_variants.append(compact)
    unique_llpin_variants = list(dict.fromkeys(unique_llpin_variants))

    if unique_llpin_variants:
        llp_rows = (
            db.session.query(LLP)
            .options(joinedload(LLP.source))
            .filter(LLP.llpin.in_(unique_llpin_variants))
            .all()
        )
        for row in llp_rows:
            key_upper = row.llpin.upper()
            llps_by_llpin[key_upper] = row.to_dict()
            # Also index by canonical hyphenated form if stored compactly
            if "-" not in key_upper and len(key_upper) == 7:
                llps_by_llpin[f"{key_upper[:3]}-{key_upper[3:]}"] = row.to_dict()

    return companies_by_cin, llps_by_llpin


def get_dataset_statistics() -> dict:
    """Fetch counts and dataset import metadata from PostgreSQL."""
    total_companies = db.session.query(Company).count()
    total_llps = db.session.query(LLP).count()
    sources = db.session.query(DataSource).order_by(DataSource.created_at.desc()).all()
    latest_import = (
        db.session.query(DatasetImport).order_by(DatasetImport.imported_at.desc()).first()
    )

    return {
        "total_companies": total_companies,
        "total_llps": total_llps,
        "total_records": total_companies + total_llps,
        "data_sources": [source.to_dict() for source in sources],
        "last_import": latest_import.to_dict() if latest_import else None,
        "last_import_date": (
            latest_import.imported_at.isoformat() if latest_import and latest_import.imported_at else None
        ),
    }
