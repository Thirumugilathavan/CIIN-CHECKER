from datetime import datetime, timezone
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LLP(db.Model):
    __tablename__ = "llps"

    id = db.Column(db.BigInteger, primary_key=True)
    # Intentionally allows flexible length (VARCHAR(30)) per database design rules
    llpin = db.Column(db.String(30), unique=True, nullable=False, index=True)
    llp_name = db.Column(db.Text, nullable=True, index=True)
    llp_status = db.Column(db.String(100), nullable=True, index=True)
    incorporation_date = db.Column(db.Date, nullable=True)
    registered_state = db.Column(db.String(100), nullable=True, index=True)
    roc_code = db.Column(db.String(100), nullable=True)
    source_id = db.Column(
        db.BigInteger,
        db.ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    last_verified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    source = db.relationship("DataSource", back_populates="llps")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "llpin": self.llpin,
            "llp_name": self.llp_name,
            "llp_status": self.llp_status,
            "incorporation_date": (
                self.incorporation_date.isoformat() if self.incorporation_date else None
            ),
            "registered_state": self.registered_state,
            "roc_code": self.roc_code,
            "source_id": self.source_id,
            "source": self.source.to_dict() if self.source else None,
            "last_verified_at": (
                self.last_verified_at.isoformat() if self.last_verified_at else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
