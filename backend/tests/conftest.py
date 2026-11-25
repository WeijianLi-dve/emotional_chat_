"""Keep automated tests isolated from the default MySQL development database."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


_test_root = Path(tempfile.mkdtemp(prefix="xinyu-pytest-"))
os.environ["USE_SQLITE"] = "1"
os.environ["SQLITE_PATH"] = str(_test_root / "test.db")
os.environ["USE_SQLITE_FALLBACK"] = "0"
os.environ.pop("DATABASE_URL", None)
os.environ.pop("DEBUG", None)
