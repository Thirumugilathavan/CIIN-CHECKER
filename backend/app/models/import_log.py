from datetime import datetime, timezone
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DatasetImport(db.Model):
    __tablename__ = "dataset_imports"

    id = db.Column(db.BigInteger, primary_key=True)
    dataset_name = db.Column(db.String(255), nullable=False)
    import_type = db.Column(db.String(30), nullable=False, default="API")
    filename = db.Column(db.String(255), nullable=False)
    started_at = db.Column(db.DateTime(timezone=True), nullable=True, default=utcnow)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    total_records = db.Column(db.Integer, nullable=False, default=0)
    inserted_records = db.Column(db.Integer, nullable=False, default=0)
    updated_records = db.Column(db.Integer, nullable=False, default=0)
    skipped_records = db.Column(db.Integer, nullable=False, default=0)
    failed_records = db.Column(db.Integer, nullable=False, default=0)
    imported_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    status = db.Column(db.String(50), nullable=False)
    error_summary = db.Column(db.JSON, nullable=True)
    rejected_rows = db.Column(db.JSON, nullable=True)
    source_id = db.Column(
        db.BigInteger,
        db.ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    source = db.relationship("DataSource", back_populates="dataset_imports")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "dataset_name": self.dataset_name,
            "import_type": self.import_type,
            "filename": self.filename,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "total_records": self.total_records,
            "inserted_records": self.inserted_records,
            "updated_records": self.updated_records,
            "skipped_records": self.skipped_records,
            "failed_records": self.failed_records,
            "imported_at": self.imported_at.isoformat() if self.imported_at else None,
            "status": self.status,
            "error_summary": self.error_summary,
            "rejected_count": len(self.rejected_rows) if isinstance(self.rejected_rows, list) else 0,
            "source_id": self.source_id,
            "source": self.source.to_dict() if self.source else None,
        }
