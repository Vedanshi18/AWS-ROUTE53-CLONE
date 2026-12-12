"""
Phase 9B-2: PostgreSQL driver + dialect readiness (no live DB required).

Does not migrate or touch local route53.db.
Run from the backend folder:

    .venv\\Scripts\\python.exe -m unittest test_postgres_readiness.py -v
"""

from __future__ import annotations

import os
import unittest
from unittest import mock

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

import models  # noqa: F401 — register all tables on Base.metadata
from database import Base, create_db_engine, is_sqlite_url
from settings import get_database_url, normalize_database_url


class PostgresDriverTestCase(unittest.TestCase):
    def test_psycopg_driver_importable(self):
        import psycopg  # noqa: F401

        self.assertTrue(hasattr(psycopg, "connect"))


class DatabaseUrlNormalizationTestCase(unittest.TestCase):
    def test_sqlite_urls_unchanged(self):
        self.assertEqual(
            normalize_database_url("sqlite:///./route53.db"),
            "sqlite:///./route53.db",
        )
        self.assertTrue(is_sqlite_url("sqlite:///./route53.db"))

    def test_postgres_schemes_normalized_for_psycopg(self):
        self.assertEqual(
            normalize_database_url("postgresql://user:pass@host:5432/db"),
            "postgresql+psycopg://user:pass@host:5432/db",
        )
        self.assertEqual(
            normalize_database_url("postgres://user:pass@host/db"),
            "postgresql+psycopg://user:pass@host/db",
        )
        self.assertEqual(
            normalize_database_url("postgresql+psycopg://user:pass@host/db"),
            "postgresql+psycopg://user:pass@host/db",
        )
        self.assertFalse(is_sqlite_url("postgresql+psycopg://user:pass@host/db"))

    def test_get_database_url_normalizes_postgres_from_env(self):
        with mock.patch.dict(
            os.environ,
            {"DATABASE_URL": "postgresql://u:p@localhost:5432/route53"},
        ):
            self.assertEqual(
                get_database_url(),
                "postgresql+psycopg://u:p@localhost:5432/route53",
            )


class PostgresDialectModelTestCase(unittest.TestCase):
    def test_all_models_compile_to_postgresql_ddl(self):
        dialect = postgresql.dialect()
        table_names = {table.name for table in Base.metadata.sorted_tables}
        self.assertEqual(
            table_names,
            {"users", "auth_sessions", "hosted_zones", "dns_records"},
        )

        for table in Base.metadata.sorted_tables:
            ddl = str(CreateTable(table).compile(dialect=dialect))
            self.assertIn(f"CREATE TABLE {table.name}", ddl)
            # Foreign keys should appear for child tables.
            if table.name in {"auth_sessions", "hosted_zones", "dns_records"}:
                self.assertIn("FOREIGN KEY", ddl)

    def test_create_db_engine_accepts_postgres_url_without_connecting(self):
        # Engine construction is lazy; this validates URL/driver resolution.
        engine = create_db_engine(
            "postgresql+psycopg://user:pass@127.0.0.1:5432/route53"
        )
        try:
            self.assertEqual(engine.dialect.name, "postgresql")
            self.assertFalse(is_sqlite_url(str(engine.url)))
        finally:
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
