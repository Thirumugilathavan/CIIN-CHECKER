"""Initial schema for CIN & LLPIN Checker PostgreSQL database.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-30 15:00:00.000000+00:00
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "data_sources",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("source_name", sa.String(length=255), nullable=False),
        sa.Column("source_type", sa.String(length=100), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "dataset_imports",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("dataset_name", sa.String(length=255), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("total_records", sa.Integer(), nullable=False),
        sa.Column("inserted_records", sa.Integer(), nullable=False),
        sa.Column("updated_records", sa.Integer(), nullable=False),
        sa.Column("failed_records", sa.Integer(), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("source_id", sa.BigInteger(), nullable=True),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_dataset_imports_imported_at", "dataset_imports", ["imported_at"], unique=False)
    op.create_index("ix_dataset_imports_source_id", "dataset_imports", ["source_id"], unique=False)

    op.create_table(
        "companies",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("cin", sa.String(length=21), nullable=False),
        sa.Column("company_name", sa.Text(), nullable=False),
        sa.Column("company_status", sa.String(length=100), nullable=True),
        sa.Column("listing_status", sa.String(length=100), nullable=True),
        sa.Column("company_class", sa.String(length=100), nullable=True),
        sa.Column("company_category", sa.String(length=150), nullable=True),
        sa.Column("company_subcategory", sa.String(length=150), nullable=True),
        sa.Column("incorporation_date", sa.Date(), nullable=True),
        sa.Column("registration_year", sa.Integer(), nullable=True),
        sa.Column("state_code", sa.String(length=2), nullable=True),
        sa.Column("registered_state", sa.String(length=100), nullable=True),
        sa.Column("roc_code", sa.String(length=100), nullable=True),
        sa.Column("authorized_capital", sa.Numeric(precision=20, scale=2), nullable=True),
        sa.Column("paid_up_capital", sa.Numeric(precision=20, scale=2), nullable=True),
        sa.Column("source_id", sa.BigInteger(), nullable=True),
        sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cin"),
    )
    op.create_index("ix_companies_cin", "companies", ["cin"], unique=True)
    op.create_index("ix_companies_company_name", "companies", ["company_name"], unique=False)
    op.create_index("ix_companies_company_status", "companies", ["company_status"], unique=False)
    op.create_index("ix_companies_registered_state", "companies", ["registered_state"], unique=False)
    op.create_index("ix_companies_source_id", "companies", ["source_id"], unique=False)

    op.create_table(
        "llps",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("llpin", sa.String(length=30), nullable=False),
        sa.Column("llp_name", sa.Text(), nullable=True),
        sa.Column("llp_status", sa.String(length=100), nullable=True),
        sa.Column("incorporation_date", sa.Date(), nullable=True),
        sa.Column("registered_state", sa.String(length=100), nullable=True),
        sa.Column("roc_code", sa.String(length=100), nullable=True),
        sa.Column("source_id", sa.BigInteger(), nullable=True),
        sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("llpin"),
    )
    op.create_index("ix_llps_llpin", "llps", ["llpin"], unique=True)
    op.create_index("ix_llps_llp_name", "llps", ["llp_name"], unique=False)
    op.create_index("ix_llps_llp_status", "llps", ["llp_status"], unique=False)
    op.create_index("ix_llps_registered_state", "llps", ["registered_state"], unique=False)
    op.create_index("ix_llps_source_id", "llps", ["source_id"], unique=False)


def downgrade():
    op.drop_index("ix_llps_source_id", table_name="llps")
    op.drop_index("ix_llps_registered_state", table_name="llps")
    op.drop_index("ix_llps_llp_status", table_name="llps")
    op.drop_index("ix_llps_llp_name", table_name="llps")
    op.drop_index("ix_llps_llpin", table_name="llps")
    op.drop_table("llps")

    op.drop_index("ix_companies_source_id", table_name="companies")
    op.drop_index("ix_companies_registered_state", table_name="companies")
    op.drop_index("ix_companies_company_status", table_name="companies")
    op.drop_index("ix_companies_company_name", table_name="companies")
    op.drop_index("ix_companies_cin", table_name="companies")
    op.drop_table("companies")

    op.drop_index("ix_dataset_imports_source_id", table_name="dataset_imports")
    op.drop_index("ix_dataset_imports_imported_at", table_name="dataset_imports")
    op.drop_table("dataset_imports")

    op.drop_table("data_sources")
