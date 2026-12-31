from datetime import datetime, timezone
from app.extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Company(db.Model):
    __tablename__ = "companies"

    id = db.Column(db.BigInteger().with_variant(db.Integer, "sqlite"), primary_key=True)
    cin = db.Column(db.String(21), unique=True, nullable=False, index=True)
    company_name = db.Column(db.Text, nullable=False, index=True)
    company_status = db.Column(db.String(100), nullable=True, index=True)
    listing_status = db.Column(db.String(100), nullable=True)
    company_class = db.Column(db.String(100), nullable=True, index=True)
    company_category = db.Column(db.String(150), nullable=True, index=True)
    company_subcategory = db.Column(db.String(150), nullable=True)
    incorporation_date = db.Column(db.Date, nullable=True, index=True)
    registration_year = db.Column(db.Integer, nullable=True)
    state_code = db.Column(db.String(2), nullable=True, index=True)
    registered_state = db.Column(db.String(100), nullable=True, index=True)
    roc_code = db.Column(db.String(100), nullable=True, index=True)
    authorized_capital = db.Column(db.Numeric(20, 2), nullable=True)
    paid_up_capital = db.Column(db.Numeric(20, 2), nullable=True)
    registered_office_address = db.Column(db.Text, nullable=True)
    indian_foreign_company = db.Column(db.String(100), nullable=True)
    nic_code = db.Column(db.String(20), nullable=True, index=True)
    industrial_classification = db.Column(db.Text, nullable=True)
    raw_source_data = db.Column(db.JSON, nullable=True)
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

    source = db.relationship("DataSource", back_populates="companies")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "cin": self.cin,
            "company_name": self.company_name,
            "company_status": self.company_status,
            "listing_status": self.listing_status,
            "company_class": self.company_class,
            "company_category": self.company_category,
            "company_subcategory": self.company_subcategory,
            "incorporation_date": (
                self.incorporation_date.isoformat() if self.incorporation_date else None
            ),
            "registration_year": self.registration_year,
            "state_code": self.state_code,
            "registered_state": self.registered_state,
            "roc_code": self.roc_code,
            "authorized_capital": (
                str(self.authorized_capital) if self.authorized_capital is not None else None
            ),
            "paid_up_capital": (
                str(self.paid_up_capital) if self.paid_up_capital is not None else None
            ),
            "registered_office_address": self.registered_office_address,
            "indian_foreign_company": self.indian_foreign_company,
            "nic_code": self.nic_code,
            "industrial_classification": self.industrial_classification,
            "source_id": self.source_id,
            "source": self.source.to_dict() if self.source else None,
            "last_verified_at": (
                self.last_verified_at.isoformat() if self.last_verified_at else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
