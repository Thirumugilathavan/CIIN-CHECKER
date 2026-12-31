from pathlib import Path

import pytest

from app import create_app
from app.extensions import db
from app.models import LLP


@pytest.fixture()
def cli_app(tmp_path: Path):
    db_file = tmp_path / "cli_test.sqlite"
    application = create_app(
        "testing",
        {"SQLALCHEMY_DATABASE_URI": f"sqlite:///{db_file.as_posix()}"},
    )
    with application.app_context():
        db.create_all()
        yield application
        db.session.remove()
        db.engine.dispose()


def test_dataset_status_cli_command(cli_app):
    runner = cli_app.test_cli_runner()
    res = runner.invoke(args=["dataset-status"])
    assert res.exit_code == 0
    assert "Companies: 0 | LLPs: 0" in res.output


def test_import_llps_cli_command_and_idempotent_rerun(cli_app, tmp_path: Path):
    csv_file = tmp_path / "sample_mca_llps.csv"
    csv_file.write_text(
        "\n".join(
            [
                'LLPin,"LLP  Name","Company Registration Date","Company ROC","Company State","Company District","Company Status"',
                'AAA-0016,"AAB FOODS LLP",2009-05-22,"ROC Chennai","Tamil Nadu",Chennai,Active',
                'AAY-4691,"null",2021-09-06,"ROC Coimbatore","Tamil Nadu",Coimbatore,Active',
            ]
        ),
        encoding="utf-8",
    )

    runner = cli_app.test_cli_runner()
    first = runner.invoke(args=["import-llps", "--file", str(csv_file)])
    assert first.exit_code == 0
    assert "LLP Import COMPLETED:" in first.output
    assert "inserted=2" in first.output

    with cli_app.app_context():
        assert db.session.query(LLP).count() == 2
        sparse = db.session.query(LLP).filter_by(llpin="AAY-4691").first()
        assert sparse is not None and sparse.llp_name is None and sparse.llp_status == "Active"

    # Re-importing identical file must skip both records without duplicates
    second = runner.invoke(args=["import-llps", "--file", str(csv_file)])
    assert second.exit_code == 0
    assert "inserted=0" in second.output
    assert "skipped=2" in second.output

    status_after = runner.invoke(args=["dataset-status"])
    assert status_after.exit_code == 0
    assert "LLPs: 2" in status_after.output
    assert "Tamil Nadu (2)" in status_after.output
