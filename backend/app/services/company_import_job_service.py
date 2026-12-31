"""Durable, resumable background worker service for paginated data.gov.in Company imports."""

from __future__ import annotations

from datetime import datetime, timezone
import threading
import time
from typing import Any

from flask import Flask
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models import Company, DatasetImport, DatasetImportBatch
from app.services.company_import_service import (
    DATA_GOV_RESOURCE_URL,
    DATA_GOV_SOURCE_NAME,
    _get_or_create_source,
    _upsert_company_batch,
)
from app.services.data_gov_client import DATA_COVERAGE_NOTE, DataGovApiError, fetch_company_master_page

ACTIVE_JOB_STATUSES = ("QUEUED", "RUNNING", "PAUSING")
RESUMABLE_JOB_STATUSES = ("PAUSED", "INTERRUPTED", "FAILED", "PARTIAL", "CANCELLED")
PROCESS_BOOT_AT = datetime.now(timezone.utc)
STALE_HEARTBEAT_SECONDS = 180

_job_lock = threading.Lock()
_active_threads: dict[int, threading.Thread] = {}


class ImportConflictError(Exception):
    """Raised when attempting to launch a concurrent import job."""

    def __init__(self, message: str, active_job: dict[str, Any] | None = None):
        super().__init__(message)
        self.active_job = active_job


class ImportNotFoundError(Exception):
    """Raised when no matching company import job exists."""


class ImportStateError(Exception):
    """Raised when a job action is invalid for the current job state."""


class BulkImportDisabledError(Exception):
    """Raised when bulk CIN downloads are disabled in favor of live API lookups."""


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _is_worker_alive(import_id: int) -> bool:
    thread = _active_threads.get(import_id)
    return bool(thread is not None and thread.is_alive())


def reconcile_orphaned_jobs() -> int:
    """Mark jobs orphaned by a previous server process restart as INTERRUPTED so they can resume."""
    now = _utcnow()
    active_jobs = (
        db.session.query(DatasetImport)
        .filter(
            DatasetImport.job_mode == "BACKGROUND_API",
            DatasetImport.status.in_(ACTIVE_JOB_STATUSES),
        )
        .all()
    )
    updated_count = 0
    for job in active_jobs:
        if _is_worker_alive(job.id):
            continue
        hb = _ensure_aware(job.heartbeat_at or job.started_at)
        stale_by_restart = hb is None or hb < PROCESS_BOOT_AT
        stale_by_age = hb is not None and (now - hb).total_seconds() > STALE_HEARTBEAT_SECONDS
        if stale_by_restart or stale_by_age:
            job.status = "INTERRUPTED"
            job.pause_requested = False
            job.last_error = (
                job.last_error
                or f"Background worker interrupted; safely resume from offset {job.current_offset}."
            )
            updated_count += 1
    if updated_count:
        db.session.commit()
    return updated_count


def _get_active_background_job() -> DatasetImport | None:
    jobs = (
        db.session.query(DatasetImport)
        .filter(
            DatasetImport.job_mode == "BACKGROUND_API",
            DatasetImport.status.in_(ACTIVE_JOB_STATUSES),
        )
        .order_by(DatasetImport.id.desc())
        .all()
    )
    for job in jobs:
        if _is_worker_alive(job.id) or job.status in ACTIVE_JOB_STATUSES:
            return job
    return None


def _get_latest_company_api_job(import_id: int | None = None) -> DatasetImport | None:
    query = db.session.query(DatasetImport).options(joinedload(DatasetImport.source))
    if import_id is not None:
        return query.filter(DatasetImport.id == import_id, DatasetImport.import_type == "API").first()

    bg_job = (
        query.filter(DatasetImport.job_mode == "BACKGROUND_API")
        .order_by(DatasetImport.id.desc())
        .first()
    )
    if bg_job is not None:
        return bg_job
    return query.filter(DatasetImport.import_type == "API").order_by(DatasetImport.id.desc()).first()


def _spawn_worker_thread(app: Flask, import_id: int, *, retry_failed_only: bool = False) -> None:
    worker = threading.Thread(
        target=_run_company_import_worker,
        args=(app, import_id, retry_failed_only),
        daemon=True,
        name=f"company-import-job-{import_id}",
    )
    _active_threads[import_id] = worker
    worker.start()


def wait_for_active_company_import(import_id: int | None = None, timeout: float = 10.0) -> None:
    """Wait helper used by tests to deterministically join background worker threads."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        with _job_lock:
            threads = (
                [t for jid, t in _active_threads.items() if import_id is None or jid == import_id]
            )
        alive = [t for t in threads if t.is_alive()]
        if not alive:
            return
        for thread in alive:
            remaining = max(0.05, deadline - time.monotonic())
            thread.join(timeout=min(remaining, 0.25))


def start_company_import_job(
    app: Flask,
    *,
    batch_size: int | None = None,
    target_limit: int | None = None,
    offset: int = 0,
    resume_from_last: bool = False,
) -> dict[str, Any]:
    """Create and launch a durable paginated background import from data.gov.in."""
    if not app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        raise BulkImportDisabledError(
            "Bulk CIN downloading is disabled. CIN lookups query the live data.gov.in API on demand."
        )
    max_batch = int(app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    default_batch = int(app.config.get("DATA_GOV_BATCH_SIZE", 100))
    safe_batch = max(1, min(int(batch_size or default_batch), max_batch))
    safe_offset = max(0, int(offset or 0))
    safe_limit = int(target_limit) if target_limit is not None else None
    if safe_limit is not None and safe_limit < 1:
        raise ValueError("limit must be at least 1 when provided.")

    with _job_lock:
        reconcile_orphaned_jobs()
        active = _get_active_background_job()
        if active is not None:
            raise ImportConflictError(
                f"Company import job #{active.id} is already {active.status} at offset {active.current_offset}.",
                active_job=active.to_dict(),
            )

        if resume_from_last:
            latest = (
                db.session.query(DatasetImport)
                .filter(
                    DatasetImport.job_mode == "BACKGROUND_API",
                    DatasetImport.status.in_(RESUMABLE_JOB_STATUSES),
                )
                .order_by(DatasetImport.id.desc())
                .first()
            )
            if latest is not None and (
                latest.target_limit is None or latest.total_records < latest.target_limit
            ):
                return _prepare_and_start_resume(
                    app, latest, batch_size=safe_batch if batch_size else None, target_limit=safe_limit
                )

        started_at = _utcnow()
        source = _get_or_create_source(
            DATA_GOV_SOURCE_NAME,
            "API",
            DATA_GOV_RESOURCE_URL,
            f"Official OGD / MCA RoC-wise Company Master Data API. {DATA_COVERAGE_NOTE}",
        )
        desc_limit = f"limit={safe_limit}" if safe_limit is not None else "full-dataset"
        job = DatasetImport(
            dataset_name="RoC Company Master Data (data.gov.in Bulk Sync)",
            import_type="API",
            filename=f"{DATA_GOV_RESOURCE_URL} (offset={safe_offset}, {desc_limit}, batch={safe_batch})",
            job_mode="BACKGROUND_API",
            start_offset=safe_offset,
            current_offset=safe_offset,
            target_limit=safe_limit,
            batch_size=safe_batch,
            pages_processed=0,
            started_at=started_at,
            heartbeat_at=started_at,
            total_records=0,
            inserted_records=0,
            updated_records=0,
            skipped_records=0,
            failed_records=0,
            status="QUEUED",
            failed_offsets=[],
            pause_requested=False,
            cancel_requested=False,
            source_id=source.id,
        )
        db.session.add(job)
        db.session.commit()

        _spawn_worker_thread(app, job.id, retry_failed_only=False)
        return job.to_dict()


def _prepare_and_start_resume(
    app: Flask,
    job: DatasetImport,
    *,
    batch_size: int | None = None,
    target_limit: int | None = None,
) -> dict[str, Any]:
    if batch_size is not None:
        max_batch = int(app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
        job.batch_size = max(1, min(int(batch_size), max_batch))
    if target_limit is not None:
        job.target_limit = max(int(target_limit), int(job.total_records or 0))
    job.pause_requested = False
    job.cancel_requested = False
    job.completed_at = None
    job.last_error = None
    job.status = "QUEUED"
    job.heartbeat_at = _utcnow()
    db.session.commit()
    _spawn_worker_thread(app, job.id, retry_failed_only=False)
    return job.to_dict()


def resume_company_import_job(
    app: Flask,
    *,
    import_id: int | None = None,
    batch_size: int | None = None,
    target_limit: int | None = None,
) -> dict[str, Any]:
    """Resume a paused, interrupted, cancelled, or partially failed company import job."""
    if not app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        raise BulkImportDisabledError(
            "Bulk CIN downloading is disabled. Historical imports cannot be resumed while live API mode is active."
        )
    with _job_lock:
        reconcile_orphaned_jobs()
        active = _get_active_background_job()
        if active is not None:
            raise ImportConflictError(
                f"Company import job #{active.id} is already {active.status}.",
                active_job=active.to_dict(),
            )

        query = db.session.query(DatasetImport).filter(DatasetImport.job_mode == "BACKGROUND_API")
        if import_id is not None:
            job = query.filter(DatasetImport.id == import_id).first()
        else:
            job = (
                query.filter(DatasetImport.status.in_(RESUMABLE_JOB_STATUSES))
                .order_by(DatasetImport.id.desc())
                .first()
            )
            if job is None:
                job = query.order_by(DatasetImport.id.desc()).first()

        if job is None:
            raise ImportNotFoundError("No resumable company master import job was found.")

        if job.status == "COMPLETED" and not (job.failed_offsets or []):
            raise ImportStateError(
                f"Import job #{job.id} is already COMPLETED at offset {job.current_offset}."
            )

        return _prepare_and_start_resume(app, job, batch_size=batch_size, target_limit=target_limit)


def pause_company_import_job(import_id: int | None = None) -> dict[str, Any]:
    """Signal the active company import job to pause cleanly after the current batch."""
    with _job_lock:
        reconcile_orphaned_jobs()
        job = _get_latest_company_api_job(import_id)
        if job is None or job.job_mode != "BACKGROUND_API":
            raise ImportNotFoundError("No active background company import job found.")
        if job.status in ("PAUSED", "INTERRUPTED"):
            return job.to_dict()
        if job.status not in ACTIVE_JOB_STATUSES:
            raise ImportStateError(f"Cannot pause job #{job.id} because its status is {job.status}.")

        job.pause_requested = True
        if _is_worker_alive(job.id):
            job.status = "PAUSING"
        else:
            job.status = "PAUSED"
            job.pause_requested = False
        db.session.commit()
        return job.to_dict()


def cancel_company_import_job(import_id: int | None = None) -> dict[str, Any]:
    """Safely cancel a running or paused company import job while preserving committed batches."""
    with _job_lock:
        reconcile_orphaned_jobs()
        job = _get_latest_company_api_job(import_id)
        if job is None or job.job_mode != "BACKGROUND_API":
            raise ImportNotFoundError("No background company import job found to cancel.")
        if job.status in ("COMPLETED", "CANCELLED"):
            return job.to_dict()

        job.cancel_requested = True
        job.pause_requested = False
        if not _is_worker_alive(job.id):
            job.status = "CANCELLED"
            job.completed_at = _utcnow()
        db.session.commit()
        return job.to_dict()


def retry_failed_company_batches(app: Flask, *, import_id: int | None = None) -> dict[str, Any]:
    """Replay recorded failed batch offsets for an import job without duplicating existing rows."""
    if not app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        raise BulkImportDisabledError(
            "Bulk CIN downloading is disabled. Batch retries are disabled in live API lookup mode."
        )
    with _job_lock:
        reconcile_orphaned_jobs()
        active = _get_active_background_job()
        if active is not None:
            raise ImportConflictError(
                f"Company import job #{active.id} is already {active.status}.",
                active_job=active.to_dict(),
            )

        job = _get_latest_company_api_job(import_id)
        if job is None or job.job_mode != "BACKGROUND_API":
            raise ImportNotFoundError("No background company import job found.")
        failed_list = job.failed_offsets if isinstance(job.failed_offsets, list) else []
        if not failed_list:
            raise ImportStateError(f"Job #{job.id} has no failed batches queued for retry.")

        job.pause_requested = False
        job.cancel_requested = False
        job.completed_at = None
        job.last_error = None
        job.status = "QUEUED"
        job.heartbeat_at = _utcnow()
        db.session.commit()
        _spawn_worker_thread(app, job.id, retry_failed_only=True)
        return job.to_dict()


def get_company_import_status(import_id: int | None = None) -> dict[str, Any]:
    """Return latest background/API company import status, batch telemetry, and resume metadata."""
    with _job_lock:
        reconcile_orphaned_jobs()

    job = _get_latest_company_api_job(import_id)
    total_companies_in_db = db.session.query(func.count(Company.id)).scalar() or 0

    recent_batches: list[dict[str, Any]] = []
    if job is not None:
        batch_rows = (
            db.session.query(DatasetImportBatch)
            .filter(DatasetImportBatch.import_id == job.id)
            .order_by(DatasetImportBatch.batch_number.desc(), DatasetImportBatch.id.desc())
            .limit(15)
            .all()
        )
        recent_batches = [b.to_dict() for b in batch_rows]

    from flask import current_app

    bulk_enabled = bool(current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False))
    worker_alive = bool(job is not None and _is_worker_alive(job.id))
    can_resume = bool(
        bulk_enabled
        and job is not None
        and job.job_mode == "BACKGROUND_API"
        and not worker_alive
        and job.status in RESUMABLE_JOB_STATUSES
    )
    return {
        "job": job.to_dict() if job else None,
        "recent_batches": recent_batches,
        "worker_alive": worker_alive,
        "can_resume": can_resume,
        "bulk_import_enabled": bulk_enabled,
        "cin_lookup_mode": "LIVE_DATA_GOV_API",
        "total_companies_in_db": int(total_companies_in_db),
        "coverage_note": DATA_COVERAGE_NOTE,
    }


def list_import_batches(import_id: int, *, page: int = 1, per_page: int = 25) -> dict[str, Any] | None:
    """Return paginated batch-level execution telemetry for a dataset import."""
    job = db.session.query(DatasetImport).filter(DatasetImport.id == import_id).first()
    if job is None:
        return None
    safe_page = max(1, page)
    safe_per_page = max(1, min(per_page, 100))
    query = db.session.query(DatasetImportBatch).filter(DatasetImportBatch.import_id == import_id)
    total = query.count()
    items = (
        query.order_by(DatasetImportBatch.batch_number.asc(), DatasetImportBatch.id.asc())
        .offset((safe_page - 1) * safe_per_page)
        .limit(safe_per_page)
        .all()
    )
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page) if total > 0 else 0
    return {
        "import_id": import_id,
        "items": [b.to_dict() for b in items],
        "pagination": {
            "page": safe_page,
            "per_page": safe_per_page,
            "total": total,
            "total_pages": total_pages,
        },
    }


def _record_failed_batch(
    *,
    job_id: int,
    batch_number: int,
    offset: int,
    batch_limit: int,
    error_message: str,
    started_at: datetime,
    mark_interrupted: bool,
) -> None:
    """Safely persist batch failure and checkpoint after rolling back dirty session state."""
    db.session.rollback()
    now = _utcnow()
    job = db.session.query(DatasetImport).filter(DatasetImport.id == job_id).first()
    if job is None:
        return

    duration_ms = int((now - started_at).total_seconds() * 1000)
    db.session.add(
        DatasetImportBatch(
            import_id=job.id,
            batch_number=batch_number,
            offset=offset,
            batch_limit=batch_limit,
            records_fetched=0,
            status="FAILED",
            error_message=error_message[:1000],
            duration_ms=duration_ms,
            started_at=started_at,
            completed_at=now,
        )
    )

    existing_failed = list(job.failed_offsets) if isinstance(job.failed_offsets, list) else []
    if not any(item.get("offset") == offset for item in existing_failed):
        existing_failed.append({"offset": offset, "limit": batch_limit, "error": error_message[:300]})
    job.failed_offsets = existing_failed
    job.last_error = error_message[:1000]
    job.heartbeat_at = now
    if mark_interrupted:
        job.status = "INTERRUPTED"
    db.session.commit()


def _finalize_job_status(job: DatasetImport, error_summary: dict[str, Any], rejected_rows: list[dict[str, Any]]) -> None:
    now = _utcnow()
    job.completed_at = now
    job.imported_at = now
    job.heartbeat_at = now
    failed_batches = job.failed_offsets if isinstance(job.failed_offsets, list) else []
    succeeded = (job.inserted_records or 0) + (job.updated_records or 0) + (job.skipped_records or 0)

    if job.cancel_requested:
        job.status = "CANCELLED"
    elif (job.failed_records or 0) == 0 and not failed_batches:
        job.status = "COMPLETED"
    elif succeeded > 0:
        job.status = "PARTIAL"
    else:
        job.status = "FAILED"

    job.error_summary = error_summary
    job.rejected_rows = rejected_rows if rejected_rows else job.rejected_rows
    db.session.commit()


def _run_company_import_worker(app: Flask, import_id: int, retry_failed_only: bool = False) -> None:
    """Execute paginated data.gov.in fetches and per-batch PostgreSQL upserts safely."""
    with app.app_context():
        try:
            job = db.session.query(DatasetImport).filter(DatasetImport.id == import_id).first()
            if job is None:
                return

            job.status = "RUNNING"
            job.heartbeat_at = _utcnow()
            db.session.commit()

            page_delay = float(app.config.get("DATA_GOV_PAGE_DELAY_SECONDS", 0.25))
            summary = dict(job.error_summary) if isinstance(job.error_summary, dict) else {}
            sample_errors = list(summary.get("sample_errors") or [])
            rejected_rows = list(job.rejected_rows) if isinstance(job.rejected_rows, list) else []

            batch_num = (
                db.session.query(func.coalesce(func.max(DatasetImportBatch.batch_number), 0))
                .filter(DatasetImportBatch.import_id == job.id)
                .scalar()
                or 0
            )

            if retry_failed_only:
                pending_slices = list(job.failed_offsets or [])
                remaining_failed: list[dict[str, Any]] = []
                for slice_spec in pending_slices:
                    db.session.refresh(job)
                    if job.cancel_requested:
                        job.status = "CANCELLED"
                        job.completed_at = _utcnow()
                        db.session.commit()
                        return
                    if job.pause_requested:
                        job.status = "PAUSED"
                        job.pause_requested = False
                        db.session.commit()
                        return

                    batch_num += 1
                    b_offset = int(slice_spec.get("offset", 0))
                    b_limit = int(slice_spec.get("limit", job.batch_size or 100))
                    batch_started = _utcnow()
                    try:
                        page = fetch_company_master_page(limit=b_limit, offset=b_offset)
                        records = page["records"]
                        counts = _upsert_company_batch(
                            records,
                            job.source_id,
                            None,
                            sample_errors,
                            rejected_rows,
                            row_offset=b_offset,
                        )
                        now = _utcnow()
                        duration_ms = int((now - batch_started).total_seconds() * 1000)
                        db.session.add(
                            DatasetImportBatch(
                                import_id=job.id,
                                batch_number=batch_num,
                                offset=b_offset,
                                batch_limit=b_limit,
                                records_fetched=len(records),
                                inserted_records=counts["inserted"],
                                updated_records=counts["updated"],
                                skipped_records=counts["skipped"],
                                failed_records=counts["failed"],
                                status="COMPLETED",
                                duration_ms=duration_ms,
                                started_at=batch_started,
                                completed_at=now,
                            )
                        )
                        job.total_records += len(records)
                        job.inserted_records += counts["inserted"]
                        job.updated_records += counts["updated"]
                        job.skipped_records += counts["skipped"]
                        job.failed_records += counts["failed"]
                        job.pages_processed += 1
                        job.last_successful_batch_at = now
                        job.heartbeat_at = now
                        if job.source:
                            job.source.last_synced_at = now
                        db.session.commit()
                    except (DataGovApiError, SQLAlchemyError) as exc:
                        remaining_failed.append(
                            {"offset": b_offset, "limit": b_limit, "error": str(exc)[:300]}
                        )
                        _record_failed_batch(
                            job_id=job.id,
                            batch_number=batch_num,
                            offset=b_offset,
                            batch_limit=b_limit,
                            error_message=str(exc),
                            started_at=batch_started,
                            mark_interrupted=False,
                        )

                db.session.refresh(job)
                job.failed_offsets = remaining_failed
                summary.update(
                    {
                        "sample_errors": sample_errors,
                        "last_offset": job.current_offset,
                        "api_total_available": job.api_total_records,
                        "api_updated_date": job.api_updated_date,
                        "coverage_note": DATA_COVERAGE_NOTE,
                    }
                )
                _finalize_job_status(job, summary, rejected_rows)
                return

            # Normal resumable forward pagination loop
            while True:
                db.session.refresh(job)
                if job.cancel_requested:
                    job.status = "CANCELLED"
                    job.completed_at = _utcnow()
                    job.heartbeat_at = _utcnow()
                    db.session.commit()
                    return
                if job.pause_requested:
                    job.status = "PAUSED"
                    job.pause_requested = False
                    job.heartbeat_at = _utcnow()
                    db.session.commit()
                    return

                if job.target_limit is not None:
                    remaining = int(job.target_limit) - int(job.total_records or 0)
                    if remaining <= 0:
                        break
                    page_limit = min(int(job.batch_size or 100), remaining)
                else:
                    page_limit = int(job.batch_size or 100)

                batch_num += 1
                batch_offset = int(job.current_offset or 0)
                batch_started = _utcnow()

                try:
                    page = fetch_company_master_page(limit=page_limit, offset=batch_offset)
                except DataGovApiError as exc:
                    _record_failed_batch(
                        job_id=job.id,
                        batch_number=batch_num,
                        offset=batch_offset,
                        batch_limit=page_limit,
                        error_message=str(exc),
                        started_at=batch_started,
                        mark_interrupted=True,
                    )
                    return

                records = page["records"]
                if page.get("total") is not None:
                    job.api_total_records = int(page["total"])
                if page.get("updated_date"):
                    job.api_updated_date = str(page["updated_date"])

                if not records:
                    break

                try:
                    counts = _upsert_company_batch(
                        records,
                        job.source_id,
                        None,
                        sample_errors,
                        rejected_rows,
                        row_offset=batch_offset,
                    )
                    now = _utcnow()
                    duration_ms = int((now - batch_started).total_seconds() * 1000)
                    db.session.add(
                        DatasetImportBatch(
                            import_id=job.id,
                            batch_number=batch_num,
                            offset=batch_offset,
                            batch_limit=page_limit,
                            records_fetched=len(records),
                            inserted_records=counts["inserted"],
                            updated_records=counts["updated"],
                            skipped_records=counts["skipped"],
                            failed_records=counts["failed"],
                            status="COMPLETED",
                            duration_ms=duration_ms,
                            started_at=batch_started,
                            completed_at=now,
                        )
                    )

                    job.current_offset = batch_offset + len(records)
                    job.total_records += len(records)
                    job.inserted_records += counts["inserted"]
                    job.updated_records += counts["updated"]
                    job.skipped_records += counts["skipped"]
                    job.failed_records += counts["failed"]
                    job.pages_processed += 1
                    job.last_successful_batch_at = now
                    job.heartbeat_at = now
                    job.last_error = None
                    if isinstance(job.failed_offsets, list) and job.failed_offsets:
                        job.failed_offsets = [
                            item for item in job.failed_offsets if item.get("offset") != batch_offset
                        ]
                    if job.source:
                        job.source.last_synced_at = now

                    summary.update(
                        {
                            "sample_errors": sample_errors,
                            "last_offset": job.current_offset,
                            "api_total_available": job.api_total_records,
                            "api_updated_date": job.api_updated_date,
                            "coverage_note": DATA_COVERAGE_NOTE,
                        }
                    )
                    job.error_summary = summary
                    if rejected_rows:
                        job.rejected_rows = rejected_rows
                    db.session.commit()
                except SQLAlchemyError as exc:
                    _record_failed_batch(
                        job_id=job.id,
                        batch_number=batch_num,
                        offset=batch_offset,
                        batch_limit=page_limit,
                        error_message=f"Database error on batch offset {batch_offset}: {type(exc).__name__}",
                        started_at=batch_started,
                        mark_interrupted=True,
                    )
                    return

                if len(records) < page_limit:
                    break
                if job.api_total_records is not None and job.current_offset >= int(job.api_total_records):
                    break
                if page_delay > 0:
                    time.sleep(min(page_delay, 2.0))

            db.session.refresh(job)
            summary.update(
                {
                    "sample_errors": sample_errors,
                    "last_offset": job.current_offset,
                    "api_total_available": job.api_total_records,
                    "api_updated_date": job.api_updated_date,
                    "coverage_note": DATA_COVERAGE_NOTE,
                }
            )
            _finalize_job_status(job, summary, rejected_rows)
        except Exception as exc:
            db.session.rollback()
            job = db.session.query(DatasetImport).filter(DatasetImport.id == import_id).first()
            if job is not None:
                job.status = "INTERRUPTED"
                job.last_error = f"Unexpected worker failure: {type(exc).__name__}"
                job.heartbeat_at = _utcnow()
                db.session.commit()
        finally:
            db.session.remove()
            with _job_lock:
                _active_threads.pop(import_id, None)
