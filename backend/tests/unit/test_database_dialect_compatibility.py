"""Database portability and fresh-install migration regression tests."""

import os
import subprocess
import sys
from pathlib import Path

from sqlalchemy import create_mock_engine, inspect, text
from sqlalchemy.dialects import mysql
from sqlalchemy.engine import create_engine
from sqlalchemy.engine.url import make_url

from backend.database import Base, _mysql_url_from_env


PROJECT_ROOT = Path(__file__).resolve().parents[3]


def test_orm_schema_compiles_for_mysql():
    statements = []

    def executor(sql, *_args, **_kwargs):
        statements.append(str(sql.compile(dialect=mysql.dialect())))

    engine = create_mock_engine("mysql+pymysql://", executor)
    Base.metadata.create_all(bind=engine)
    ddl = "\n".join(statements)

    assert "CREATE TABLE scheduler_locks" in ddl
    assert "CREATE TABLE ab_test_group_assignments" in ddl
    assert "UNIQUE (user_id, experiment_id)" in ddl


def test_mysql_dsn_escapes_password_special_characters(monkeypatch):
    monkeypatch.setenv("MYSQL_USER", "root")
    monkeypatch.setenv("MYSQL_PASSWORD", "Aa@localhost")
    monkeypatch.setenv("MYSQL_HOST", "localhost")
    monkeypatch.setenv("MYSQL_PORT", "3306")
    monkeypatch.setenv("MYSQL_DATABASE", "emotional_chat")

    parsed = make_url(_mysql_url_from_env())
    assert parsed.host == "localhost"
    assert parsed.password == "Aa@localhost"
    assert parsed.database == "emotional_chat"


def test_mysql_failure_does_not_fall_back_to_sqlite_by_default(tmp_path):
    env = {
        key: value
        for key, value in os.environ.items()
        if key
        not in {
            "DATABASE_URL",
            "DB_TYPE",
            "USE_SQLITE",
            "USE_SQLITE_FALLBACK",
            "SQLITE_PATH",
        }
    }
    env.update(
        {
            "MYSQL_HOST": "127.0.0.1",
            "MYSQL_PORT": "1",
            "MYSQL_USER": "invalid",
            "MYSQL_PASSWORD": "invalid",
            "MYSQL_DATABASE": "emotional_chat",
        }
    )
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "import backend.database as db; print(db.DATABASE_BACKEND)",
        ],
        cwd=PROJECT_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=20,
    )

    assert result.returncode != 0
    assert "默认数据库为 MySQL" in result.stderr


def test_sqlite_fallback_requires_explicit_opt_in():
    env = {
        key: value
        for key, value in os.environ.items()
        if key
        not in {
            "DATABASE_URL",
            "DB_TYPE",
            "USE_SQLITE",
            "SQLITE_PATH",
        }
    }
    env.update(
        {
            "USE_SQLITE_FALLBACK": "1",
            "MYSQL_HOST": "127.0.0.1",
            "MYSQL_PORT": "1",
            "MYSQL_USER": "invalid",
            "MYSQL_PASSWORD": "invalid",
            "MYSQL_DATABASE": "emotional_chat",
        }
    )
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "import backend.database as db; print(db.DATABASE_BACKEND, db.DATABASE_FALLBACK_ACTIVE)",
        ],
        cwd=PROJECT_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=20,
    )

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "sqlite True"


def test_fresh_sqlite_database_can_upgrade_to_head(tmp_path):
    database_path = tmp_path / "fresh.db"
    env = {
        **os.environ,
        "DATABASE_URL": f"sqlite:///{database_path}",
        "USE_SQLITE": "0",
        "USE_SQLITE_FALLBACK": "0",
    }
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=PROJECT_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert result.returncode == 0, result.stderr
    engine = create_engine(f"sqlite:///{database_path}")
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    assert "scheduler_locks" in table_names
    assert "runtime_feature_flags" in table_names
    assert "ab_test_group_assignments" in table_names
    assert "memory_items" in table_names
    assert "admin_password_reset_secrets" in table_names
    with engine.connect() as connection:
        version = connection.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar()
    assert version == "030"
