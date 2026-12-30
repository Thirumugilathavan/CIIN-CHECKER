import sys
from pathlib import Path

import pytest

# Ensure backend root is importable regardless of pytest invocation directory
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import create_app


@pytest.fixture()
def app():
    application = create_app("testing")
    application.config.update(TESTING=True)
    return application


@pytest.fixture()
def client(app):
    return app.test_client()
