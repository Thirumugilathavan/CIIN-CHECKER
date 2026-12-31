"""Vercel Python Serverless Function entrypoint exporting the Flask WSGI `app`."""

from __future__ import annotations

import os
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

if os.getenv("VERCEL") and not os.getenv("FLASK_ENV"):
    os.environ["FLASK_ENV"] = "production"

from app import create_app

app = create_app(os.getenv("FLASK_ENV", "production" if os.getenv("VERCEL") else "development"))
