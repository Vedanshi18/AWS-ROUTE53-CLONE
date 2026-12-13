"""Unit tests for Python 3.13-safe partitioned session cookie headers."""

from __future__ import annotations

import os
import unittest
from unittest import mock

from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

from session_cookies import (
    build_set_cookie_header,
    clear_session_cookie,
    set_session_cookie,
)
from settings import session_cookie_attrs


class SessionCookieHeaderTestCase(unittest.TestCase):
    def test_build_header_rejects_unsafe_values(self):
        with self.assertRaises(ValueError):
            build_set_cookie_header(name="session_token", value="bad;value")

    def test_cross_origin_header_has_chips_attrs_without_domain(self):
        with mock.patch.dict(
            os.environ,
            {"COOKIE_SAMESITE": "none", "COOKIE_SECURE": "true"},
            clear=False,
        ):
            os.environ.pop("COOKIE_PARTITIONED", None)
            header = build_set_cookie_header(
                name="session_token",
                value="abc_URL-safe.token~1",
                max_age=604800,
            )
        self.assertTrue(header.startswith("session_token=abc_URL-safe.token~1"))
        self.assertIn("HttpOnly", header)
        self.assertIn("Secure", header)
        self.assertIn("Path=/", header)
        self.assertIn("SameSite=None", header)
        self.assertIn("Partitioned", header)
        self.assertIn("Max-Age=604800", header)
        self.assertNotIn("Domain=", header)

    def test_local_lax_header_omits_partitioned(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("COOKIE_SECURE", None)
            os.environ.pop("COOKIE_SAMESITE", None)
            os.environ.pop("COOKIE_PARTITIONED", None)
            header = build_set_cookie_header(
                name="session_token",
                value="localtoken",
                max_age=60,
            )
        self.assertIn("SameSite=Lax", header)
        self.assertNotIn("Partitioned", header)
        self.assertNotIn("Secure", header)

    def test_set_and_clear_append_matching_headers(self):
        with mock.patch.dict(
            os.environ,
            {"COOKIE_SAMESITE": "none", "COOKIE_SECURE": "true"},
            clear=False,
        ):
            os.environ.pop("COOKIE_PARTITIONED", None)
            response = Response()
            set_session_cookie(
                response,
                name="session_token",
                value="tok123",
                max_age=100,
            )
            clear_session_cookie(response, name="session_token")
            headers = response.headers.getlist("set-cookie")
        self.assertEqual(len(headers), 2)
        self.assertIn("Partitioned", headers[0])
        self.assertIn("Partitioned", headers[1])
        self.assertIn("Max-Age=0", headers[1])
        self.assertRegex(headers[1], r"SameSite=None")
        self.assertRegex(headers[1], r"Secure")
        self.assertNotIn("Domain=", headers[0])
        self.assertNotIn("Domain=", headers[1])

    def test_starlette_partitioned_kwarg_is_not_required(self):
        """Ensure attrs exist but we never need Starlette partitioned=True."""
        with mock.patch.dict(
            os.environ,
            {"COOKIE_SAMESITE": "none", "COOKIE_SECURE": "true"},
            clear=False,
        ):
            os.environ.pop("COOKIE_PARTITIONED", None)
            attrs = session_cookie_attrs()
        self.assertTrue(attrs["partitioned"])
        self.assertTrue(attrs["secure"])
        self.assertEqual(attrs["samesite"], "none")


class CrossOriginCredentialedFlowTestCase(unittest.TestCase):
    """
    Simulate FE top-level site → API credentialed requests.

    Opening /auth/me as a first-party navigation is NOT equivalent; these
    requests carry the frontend Origin and Cookie header like fetch().
    """

    def setUp(self):
        self._env = {
            key: os.environ.get(key)
            for key in ("COOKIE_SECURE", "COOKIE_SAMESITE", "COOKIE_PARTITIONED")
        }
        os.environ["COOKIE_SECURE"] = "true"
        os.environ["COOKIE_SAMESITE"] = "none"
        os.environ.pop("COOKIE_PARTITIONED", None)

        app = FastAPI()

        @app.post("/login")
        def login(response: Response):
            set_session_cookie(
                response,
                name="session_token",
                value="fe-top-level-token",
                max_age=600,
            )
            return {"ok": True}

        @app.get("/me")
        def me():
            return {"ok": True}

        @app.post("/logout")
        def logout(response: Response):
            clear_session_cookie(response, name="session_token")
            return {"ok": True}

        self.frontend_origin = "https://cloudsphere.up.railway.app"
        self.client = TestClient(app, base_url="https://api.example.test")

    def tearDown(self):
        for key, value in self._env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def test_login_set_cookie_from_frontend_origin(self):
        response = self.client.post(
            "/login",
            headers={"Origin": self.frontend_origin},
        )
        self.assertEqual(response.status_code, 200)
        header = response.headers.get_list("set-cookie")[0]
        self.assertRegex(header, r"^session_token=fe-top-level-token")
        self.assertIn("Partitioned", header)
        self.assertIn("SameSite=None", header)
        self.assertIn("Secure", header)
        self.assertIn("HttpOnly", header)
        self.assertNotIn("Domain=", header)

        # Follow-up credentialed call as the frontend would make (same jar).
        me = self.client.get(
            "/me",
            headers={"Origin": self.frontend_origin},
        )
        self.assertEqual(me.status_code, 200)
        self.assertIn("session_token", self.client.cookies)

    def test_logout_expires_partitioned_cookie(self):
        self.client.post("/login", headers={"Origin": self.frontend_origin})
        logout = self.client.post(
            "/logout",
            headers={"Origin": self.frontend_origin},
        )
        self.assertEqual(logout.status_code, 200)
        header = logout.headers.get_list("set-cookie")[0]
        self.assertIn("Partitioned", header)
        self.assertIn("Max-Age=0", header)
        self.assertRegex(header, r'SameSite=None')


if __name__ == "__main__":
    unittest.main()
