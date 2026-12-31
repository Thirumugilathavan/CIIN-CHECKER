from datetime import datetime, timezone
import sqlalchemy as sa
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DatasetImport(db.Model):
    __tablename__ = "dataset_imports"

    id = db.Column(db.BigInteger().with_variant(db.Integer, "sqlite"), primary_key=True)
    dataset_name = db.Column(db.String(255), nullable=False)
    import_type = db.Column(db.String(30), nullable=False, default="API")
    filename = db.Column(db.String(255), nullable=False)
    job_mode = db.Column(db.String(30), nullable=False, default="SYNC", server_default="SYNC")
    start_offset = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    current_offset = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    target_limit = db.Column(db.Integer, nullable=True)
    batch_size = db.Column(db.Integer, nullable=False, default=100, server_default="100")
    api_total_records = db.Column(db.BigInteger, nullable=True)
    api_updated_date = db.Column(db.String(100), nullable=True)
    pages_processed = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    started_at = db.Column(db.DateTime(timezone=True), nullable=True, default=utcnow)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_successful_batch_at = db.Column(db.DateTime(timezone=True), nullable=True)
    heartbeat_at = db.Column(db.DateTime(timezone=True), nullable=True)
    total_records = db.Column(db.Integer, nullable=False, default=0)
    inserted_records = db.Column(db.Integer, nullable=False, default=0)
    updated_records = db.Column(db.Integer, nullable=False, default=0)
    skipped_records = db.Column(db.Integer, nullable=False, default=0)
    failed_records = db.Column(db.Integer, nullable=False, default=0)
    imported_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    status = db.Column(db.String(50), nullable=False, index=True)
    last_error = db.Column(db.Text, nullable=True)
    error_summary = db.Column(db.JSON, nullable=True)
    rejected_rows = db.Column(db.JSON, nullable=True)
    failed_offsets = db.Column(db.JSON, nullable=True)
    pause_requested = db.Column(db.Boolean, nullable=False, default=False, server_default=sa.false())
    cancel_requested = db.Column(db.Boolean, nullable=False, default=False, server_default=sa.false())
    source_id = db.Column(
        db.BigInteger,
        db.ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    source = db.relationship("DataSource", back_populates="dataset_imports")
    batches = db.relationship(
        "DatasetImportBatch",
        back_populates="dataset_import",
        cascade="all, delete-orphan",
        order_by="DatasetImportBatch.batch_number.desc()",
        lazy="dynamic",
    )

    def progress_percent(self) -> float | None:
        if self.status == "COMPLETED":
            return 100.0
        target_total = None
        if self.target_limit and self.target_limit > 0:
            target_total = self.target_limit
        elif self.api_total_records and self.api_total_records > 0:
            target_total = max(1, int(self.api_total_records) - int(self.start_offset or 0))
        if not target_total:
            return None
        processed = max(0, int(self.total_records or 0))
        return round(min(100.0, (processed / target_total) * 100.0), 2)

    def to_dict(self) -> dict:
        failed_batches = self.failed_offsets if isinstance(self.failed_offsets, list) else []
        return {
            "id": self.id,
            "dataset_name": self.dataset_name,
            "import_type": self.import_type,
            "filename": self.filename,
            "job_mode": self.job_mode,
            "start_offset": self.start_offset,
            "current_offset": self.current_offset,
            "target_limit": self.target_limit,
            "batch_size": self.batch_size,
            "api_total_records": self.api_total_records,
            "api_updated_date": self.api_updated_date,
            "pages_processed": self.pages_processed,
            "progress_percent": self.progress_percent(),
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "last_successful_batch_at": (
                self.last_successful_batch_at.isoformat() if self.last_successful_batch_at else None
            ),
            "heartbeat_at": self.heartbeat_at.isoformat() if self.heartbeat_at else None,
            "total_records": self.total_records,
            "inserted_records": self.inserted_records,
            "updated_records": self.updated_records,
            "skipped_records": self.skipped_records,
            "failed_records": self.failed_records,
            "imported_at": self.imported_at.isoformat() if self.imported_at else None,
            "status": self.status,
            "last_error": self.last_error,
            "error_summary": self.error_summary,
            "rejected_count": len(self.rejected_rows) if isinstance(self.rejected_rows, list) else 0,
            "failed_batches_count": len(failed_batches),
            "failed_offsets": failed_batches,
            "pause_requested": bool(self.pause_requested),
            "cancel_requested": bool(self.cancel_requested),
            "source_id": self.source_id,
            "source": self.source.to_dict() if self.source else None,
        }


class DatasetImportBatch(db.Model):
    __tablename__ = "dataset_import_batches"

    id = db.Column(db.BigInteger().with_variant(db.Integer, "sqlite"), primary_key=True)
    import_id = db.Column(
        db.BigInteger,
        db.ForeignKey("dataset_imports.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    batch_number = db.Column(db.Integer, nullable=False)
    offset = db.Column(db.Integer, nullable=False)
    batch_limit = db.Column(db.Integer, nullable=False)
    records_fetched = db.Column(db.Integer, nullable=False, default=0)
    inserted_records = db.Column(db.Integer, nullable=False, default=0)
    updated_records = db.Column(db.Integer, nullable=False, default=0)
    skipped_records = db.Column(db.Integer, nullable=False, default=0)
    failed_records = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(30), nullable=False, default="COMPLETED")
    error_message = db.Column(db.Text, nullable=True)
    duration_ms = db.Column(db.Integer, nullable=True)
    started_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    dataset_import = db.relationship("DatasetImport", back_populates="batches")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "import_id": self.import_id,
            "batch_number": self.batch_number,
            "offset": self.offset,
            "batch_limit": self.batch_limit,
            "records_fetched": self.records_fetched,
            "inserted_records": self.inserted_records,
            "updated_records": self.updated_records,
            "skipped_records": self.skipped_records,
            "failed_records": self.failed_records,
            "status": self.status,
            "error_message": self.error_message,
            "duration_ms": self.duration_ms,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
        }
