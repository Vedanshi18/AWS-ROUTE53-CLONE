"""
Focused tests for env-driven DATABASE_URL, CORS, and cookie settings.

Run from the backend folder:

    .venv\\Scripts\\python.exe -m unittest test_settings.py -v
"""

from __future__ import annotations

import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, SESSION_COOKIE_NAME, app, hash_password
from settings import (
    DEFAULT_CORS_ORIGIN,
    DEFAULT_DATABASE_URL,
    get_cookie_partitioned,
    get_cookie_samesite,
    get_cookie_secure,
    get_database_url,
    parse_cors_origins,
    session_cookie_kwargs,
)


class SettingsUnitTestCase(unittest.TestCase):
    def test_database_url_default_local_sqlite(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            os.environ.pop("DATABASE_URL", None)
            self.assertEqual(get_database_url(), DEFAULT_DATABASE_URL)

    def test_database_url_from_environment(self):
        with mock.patch.dict(
            os.environ, {"DATABASE_URL": "  sqlite:///./custom.db  "}, clear=False
        ):
            self.assertEqual(get_database_url(), "sqlite:///./custom.db")

    def test_database_url_blank_falls_back_to_default(self):
        with mock.patch.dict(os.environ, {"DATABASE_URL": "   "}, clear=False):
            self.assertEqual(get_database_url(), DEFAULT_DATABASE_URL)

    def test_cors_origins_default_localhost(self):
        self.assertEqual(parse_cors_origins(None), [DEFAULT_CORS_ORIGIN])
        self.assertEqual(parse_cors_origins(""), [DEFAULT_CORS_ORIGIN])
        self.assertEqual(parse_cors_origins("  ,  , "), [DEFAULT_CORS_ORIGIN])

    def test_cors_origins_multiple_trimmed(self):
        origins = parse_cors_origins(
            " https://app.example.com , http://localhost:3000, ,https://preview.example.com "
        )
        self.assertEqual(
            origins,
            [
                "https://app.example.com",
                "http://localhost:3000",
                "https://preview.example.com",
            ],
        )

    def test_cors_origins_rejects_wildcard(self):
        with self.assertRaises(ValueError) as ctx:
            parse_cors_origins("*")
        self.assertIn("cannot include '*'", str(ctx.exception))

        with self.assertRaises(ValueError):
            parse_cors_origins("http://localhost:3000, *")

    def test_cookie_secure_default_false(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            os.environ.pop("COOKIE_SECURE", None)
            self.assertFalse(get_cookie_secure())

    def test_cookie_secure_true_from_env(self):
        for value in ("true", "TRUE", "1", "yes", "on"):
            with mock.patch.dict(os.environ, {"COOKIE_SECURE": value}):
                self.assertTrue(get_cookie_secure(), msg=value)

    def test_cookie_samesite_default_lax(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            os.environ.pop("COOKIE_SAMESITE", None)
            self.assertEqual(get_cookie_samesite(), "lax")

    def test_cookie_samesite_supported_values(self):
        for value in ("lax", "strict", "none", "Lax", "NONE"):
            with mock.patch.dict(os.environ, {"COOKIE_SAMESITE": value}):
                self.assertEqual(get_cookie_samesite(), value.lower())

    def test_cookie_samesite_invalid_fails_clearly(self):
        with mock.patch.dict(os.environ, {"COOKIE_SAMESITE": "invalid"}):
            with self.assertRaises(ValueError) as ctx:
                get_cookie_samesite()
            self.assertIn("Invalid COOKIE_SAMESITE", str(ctx.exception))
            self.assertIn("lax", str(ctx.exception))

    def test_cookie_partitioned_defaults_with_samesite_none(self):
        with mock.patch.dict(
            os.environ,
            {"COOKIE_SAMESITE": "none", "COOKIE_SECURE": "true"},
            clear=False,
        ):
            os.environ.pop("COOKIE_PARTITIONED", None)
            self.assertTrue(get_cookie_partitioned())
            kwargs = session_cookie_kwargs()
            self.assertTrue(kwargs["secure"])
            self.assertEqual(kwargs["samesite"], "none")
            self.assertTrue(kwargs["partitioned"])

    def test_samesite_none_forces_secure_even_if_secure_env_false(self):
        with mock.patch.dict(
            os.environ,
            {"COOKIE_SAMESITE": "none", "COOKIE_SECURE": "false"},
            clear=False,
        ):
            os.environ.pop("COOKIE_PARTITIONED", None)
            kwargs = session_cookie_kwargs()
            self.assertTrue(kwargs["secure"])
            self.assertTrue(kwargs["partitioned"])

    def test_cookie_partitioned_can_be_disabled(self):
        with mock.patch.dict(
            os.environ,
            {
                "COOKIE_SAMESITE": "none",
                "COOKIE_SECURE": "true",
                "COOKIE_PARTITIONED": "false",
            },
            clear=False,
        ):
            self.assertFalse(get_cookie_partitioned())
            self.assertFalse(session_cookie_kwargs()["partitioned"])


class CookieAuthConfigTestCase(unittest.TestCase):
    def setUp(self):
        self._env_backup = {
            key: os.environ.get(key)
            for key in ("COOKIE_SECURE", "COOKIE_SAMESITE", "COOKIE_PARTITIONED")
        }

        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        enable_sqlite_foreign_keys(self.engine)
        self.TestingSessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=self.engine,
        )
        Base.metadata.create_all(bind=self.engine)

        def override_get_db():
            db = self.TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        # HTTPS base URL so Secure cookies are sent on follow-up requests.
        self.client = TestClient(app, base_url="https://testserver")

        db = self.TestingSessionLocal()
        try:
            user = models.User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
            )
            db.add(user)
            db.commit()
        finally:
            db.close()

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        for key, value in self._env_backup.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def _set_cookie_header(self, response) -> str:
        # Starlette may expose multiple Set-Cookie values.
        headers = response.headers.get_list("set-cookie")
        matching = [item for item in headers if item.startswith(f"{SESSION_COOKIE_NAME}=")]
        self.assertTrue(matching, msg=f"No session cookie in {headers}")
        return matching[0]

    def test_login_sets_cookie_with_default_attributes(self):
        os.environ.pop("COOKIE_SECURE", None)
        os.environ.pop("COOKIE_SAMESITE", None)
        os.environ.pop("COOKIE_PARTITIONED", None)

        response = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        header = self._set_cookie_header(response)
        self.assertIn("HttpOnly", header)
        self.assertIn("Path=/", header)
        self.assertRegex(header, r"SameSite=[Ll]ax", msg=header)
        self.assertNotIn("Secure", header)
        self.assertNotRegex(header, r"Partitioned", msg=header)

        kwargs = session_cookie_kwargs()
        self.assertFalse(kwargs["secure"])
        self.assertEqual(kwargs["samesite"], "lax")
        self.assertTrue(kwargs["httponly"])
        self.assertFalse(kwargs["partitioned"])

    def test_login_sets_secure_and_samesite_from_env(self):
        os.environ["COOKIE_SECURE"] = "true"
        os.environ["COOKIE_SAMESITE"] = "strict"
        os.environ.pop("COOKIE_PARTITIONED", None)

        response = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        header = self._set_cookie_header(response)
        self.assertIn("HttpOnly", header)
        self.assertIn("Secure", header)
        self.assertRegex(header, r"SameSite=[Ss]trict", msg=header)
        self.assertNotRegex(header, r"Partitioned", msg=header)

    def test_login_cross_origin_sets_partitioned_secure_samesite_none(self):
        os.environ["COOKIE_SECURE"] = "true"
        os.environ["COOKIE_SAMESITE"] = "none"
        os.environ.pop("COOKIE_PARTITIONED", None)

        frontend_origin = "https://cloudsphere.up.railway.app"
        response = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
            headers={"Origin": frontend_origin},
        )
        self.assertEqual(response.status_code, 200)
        header = self._set_cookie_header(response)
        self.assertIn("HttpOnly", header)
        self.assertIn("Secure", header)
        self.assertRegex(header, r"SameSite=[Nn]one", msg=header)
        self.assertRegex(header, r"Partitioned", msg=header)
        self.assertNotIn("Domain=", header)

        # Credentialed follow-ups as the frontend top-level site would make.
        me = self.client.get("/auth/me", headers={"Origin": frontend_origin})
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["email"], DEMO_EMAIL)

        zones = self.client.get(
            "/hosted-zones", headers={"Origin": frontend_origin}
        )
        self.assertEqual(zones.status_code, 200)

    def test_logout_clears_cookie_with_matching_attributes(self):
        os.environ["COOKIE_SECURE"] = "true"
        os.environ["COOKIE_SAMESITE"] = "none"
        os.environ.pop("COOKIE_PARTITIONED", None)

        frontend_origin = "https://cloudsphere.up.railway.app"
        login = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
            headers={"Origin": frontend_origin},
        )
        self.assertEqual(login.status_code, 200)

        logout = self.client.post(
            "/auth/logout", headers={"Origin": frontend_origin}
        )
        self.assertEqual(logout.status_code, 200)
        header = self._set_cookie_header(logout)
        # Clearing sets an expired cookie with the same security attributes.
        self.assertIn("HttpOnly", header)
        self.assertIn("Secure", header)
        self.assertRegex(header, r"SameSite=[Nn]one", msg=header)
        self.assertRegex(header, r"Partitioned", msg=header)
        self.assertIn("Path=/", header)

        me = self.client.get("/auth/me", headers={"Origin": frontend_origin})
        self.assertEqual(me.status_code, 401)


if __name__ == "__main__":
    unittest.main()
