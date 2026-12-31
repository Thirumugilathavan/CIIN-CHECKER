"""Safe Flask CLI commands for inspecting database status and importing local MCA LLP files."""

from __future__ import annotations

from pathlib import Path

import click
from flask import Flask
from sqlalchemy import func

from app.extensions import db
from app.models import Company, DataSource, DatasetImport, DatasetImportBatch, LLP
from app.services.file_parser import ALLOWED_EXTENSIONS, FileParseError, _parse_csv_bytes, _parse_xlsx_bytes
from app.services.llp_import_service import import_llps_from_rows


def register_cli_commands(app: Flask) -> None:
    """Register read-only status inspection and manual LLP dataset import CLI helpers."""

    @app.cli.command("dataset-status")
    def dataset_status_command() -> None:
        """Print non-sensitive table counts and LLP geographic distribution from PostgreSQL."""
        companies_count = db.session.query(func.count(Company.id)).scalar() or 0
        llps_count = db.session.query(func.count(LLP.id)).scalar() or 0
        sources_count = db.session.query(func.count(DataSource.id)).scalar() or 0
        imports_count = db.session.query(func.count(DatasetImport.id)).scalar() or 0
        batches_count = db.session.query(func.count(DatasetImportBatch.id)).scalar() or 0

        states = (
            db.session.query(
                func.coalesce(LLP.registered_state, "(NULL)"),
                func.count(LLP.id),
            )
            .group_by(LLP.registered_state)
            .order_by(func.count(LLP.id).desc())
            .all()
        )
        rocs = (
            db.session.query(
                func.coalesce(LLP.roc_code, "(NULL)"),
                func.count(LLP.id),
            )
            .group_by(LLP.roc_code)
            .order_by(func.count(LLP.id).desc())
            .all()
        )

        click.echo(
            f"Companies: {companies_count} | LLPs: {llps_count} | "
            f"DataSources: {sources_count} | Imports: {imports_count} | Batches: {batches_count}"
        )
        click.echo(f"LLP States: {', '.join(f'{s} ({n})' for s, n in states) or 'None'}")
        click.echo(f"LLP ROCs: {', '.join(f'{r} ({n})' for r, n in rocs) or 'None'}")

    @app.cli.command("import-llps")
    @click.option(
        "--file",
        "file_path",
        required=True,
        type=click.Path(exists=True, dir_okay=False, resolve_path=True),
        help="Path to locally downloaded official MCA LLP .csv or .xlsx file.",
    )
    @click.option(
        "--batch-size",
        default=500,
        show_default=True,
        type=int,
        help="Rows committed per transaction batch.",
    )
    def import_llps_command(file_path: str, batch_size: int) -> None:
        """Import or non-destructively upsert MCA LLP records from a local CSV/XLSX dataset."""
        path = Path(file_path)
        ext = path.suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise click.ClickException("Unsupported file format. Only .csv and .xlsx files are supported.")

        raw_bytes = path.read_bytes()
        max_rows = int(app.config.get("MAX_UPLOAD_ROWS", 100000))
        try:
            if ext == ".csv":
                import_type = "CSV"
                _, rows = _parse_csv_bytes(raw_bytes, max_rows=max_rows)
            else:
                import_type = "XLSX"
                _, rows = _parse_xlsx_bytes(raw_bytes, max_rows=max_rows)
        except FileParseError as exc:
            raise click.ClickException(str(exc)) from exc

        summary = import_llps_from_rows(
            rows=rows,
            filename=path.name,
            import_type=import_type,
            batch_size=max(50, min(batch_size, 1000)),
        )
        rec = summary.get("import_record") or summary
        click.echo(
            f"LLP Import {rec.get('status')}: total={rec.get('total_records')} "
            f"inserted={rec.get('inserted_records')} updated={rec.get('updated_records')} "
            f"skipped={rec.get('skipped_records')} failed={rec.get('failed_records')}"
        )
