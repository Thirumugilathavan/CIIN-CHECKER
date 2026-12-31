"""Synchronize canonical root validation_rules.json to backend and frontend packages.

Keeping exact synchronized copies inside backend/app/utils/ and frontend/src/utils/
ensures there is only ONE authoritative validation source of truth while allowing
independent Vercel Services roots (`backend/` and `frontend/`) to build cleanly
without reading files outside their service root directories.

Usage:
    python scripts/sync_validation_rules.py          # Sync root -> backend & frontend
    python scripts/sync_validation_rules.py --check  # Verify parity (exits 1 on drift)
"""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
CANONICAL_FILE = REPO_ROOT / "validation_rules.json"
TARGETS = (
    REPO_ROOT / "backend" / "app" / "utils" / "validation_rules.json",
    REPO_ROOT / "frontend" / "src" / "utils" / "validation_rules.json",
)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync or check shared CIN/LLPIN validation rules.")
    parser.add_argument("--check", action="store_true", help="Exit non-zero if any copy drifted.")
    args = parser.parse_args()

    canonical_text = CANONICAL_FILE.read_text(encoding="utf-8")

    if args.check:
        drifted = [
            str(target.relative_to(REPO_ROOT))
            for target in TARGETS
            if not target.exists() or target.read_text(encoding="utf-8") != canonical_text
        ]
        if drifted:
            print(f"Validation rule drift detected in: {', '.join(drifted)}", file=sys.stderr)
            return 1
        print("OK: validation_rules.json synchronized across root, backend, and frontend.")
        return 0

    for target in TARGETS:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(canonical_text, encoding="utf-8")
        print(f"Synced -> {target.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
