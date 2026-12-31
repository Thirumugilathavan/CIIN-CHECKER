from datetime import datetime, timezone
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DataSource(db.Model):
    __tablename__ = "data_sources"

    id = db.Column(db.BigInteger().with_variant(db.Integer, "sqlite"), primary_key=True)
    source_name = db.Column(db.String(255), nullable=False)
    source_type = db.Column(db.String(100), nullable=False)
    source_url = db.Column(db.Text, nullable=True)
    description = db.Column(db.Text, nullable=True)
    last_synced_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    companies = db.relationship("Company", back_populates="source", lazy="dynamic")
    llps = db.relationship("LLP", back_populates="source", lazy="dynamic")
    dataset_imports = db.relationship("DatasetImport", back_populates="source", lazy="dynamic")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "source_name": self.source_name,
            "source_type": self.source_type,
            "source_url": self.source_url,
            "description": self.description,
            "last_synced_at": self.last_synced_at.isoformat() if self.last_synced_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
