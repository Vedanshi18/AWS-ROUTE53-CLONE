"""
Automated API tests for mock authentication and protected routes.

Uses an in-memory SQLite database so the local route53.db is not modified.
Run from the backend folder:

    .venv\\Scripts\\python.exe -m unittest test_auth.py test_dns_records.py -v
"""

import unittest
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import (
    DEMO_EMAIL,
    DEMO_PASSWORD,
    SESSION_COOKIE_NAME,
    app,
    hash_password,
)


class AuthAPITestCase(unittest.TestCase):
    def setUp(self):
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
        self.client = TestClient(app)

        db = self.TestingSessionLocal()
        try:
            self.user = models.User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
            )
            db.add(self.user)
            db.commit()
            db.refresh(self.user)
            self.user_id = self.user.id
        finally:
            db.close()

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()

    def _login(self, email=DEMO_EMAIL, password=DEMO_PASSWORD):
        return self.client.post(
            "/auth/login",
            json={"email": email, "password": password},
        )

    def test_login_success_sets_session_cookie(self):
        response = self._login()
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["email"], DEMO_EMAIL)
        self.assertEqual(body["id"], self.user_id)
        self.assertIn(SESSION_COOKIE_NAME, response.cookies)

        db = self.TestingSessionLocal()
        try:
            sessions = db.query(models.AuthSession).all()
            self.assertEqual(len(sessions), 1)
            self.assertEqual(sessions[0].user_id, self.user_id)
        finally:
            db.close()

    def test_login_rejects_invalid_credentials(self):
        response = self._login(password="wrong-password")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Invalid email or password")

        unknown = self._login(email="nobody@route53.local")
        self.assertEqual(unknown.status_code, 401)

    def test_session_persistence_via_auth_me(self):
        self.assertEqual(self._login().status_code, 200)

        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["email"], DEMO_EMAIL)

        me_again = self.client.get("/auth/me")
        self.assertEqual(me_again.status_code, 200)
        self.assertEqual(me_again.json()["id"], self.user_id)

    def test_logout_clears_session(self):
        self.assertEqual(self._login().status_code, 200)
        self.assertEqual(self.client.get("/auth/me").status_code, 200)

        logout = self.client.post("/auth/logout")
        self.assertEqual(logout.status_code, 200)

        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 401)

        db = self.TestingSessionLocal()
        try:
            self.assertEqual(db.query(models.AuthSession).count(), 0)
        finally:
            db.close()

    def test_protected_routes_require_authentication(self):
        endpoints = [
            ("get", "/hosted-zones"),
            ("post", "/hosted-zones"),
            ("get", "/hosted-zones/1"),
            ("patch", "/hosted-zones/1"),
            ("delete", "/hosted-zones/1"),
            ("get", "/hosted-zones/1/records"),
            ("post", "/hosted-zones/1/records"),
            ("get", "/hosted-zones/1/records/1"),
            ("patch", "/hosted-zones/1/records/1"),
            ("delete", "/hosted-zones/1/records/1"),
            ("get", "/auth/me"),
        ]

        for method, path in endpoints:
            with self.subTest(method=method, path=path):
                request = getattr(self.client, method)
                if method in {"post", "patch"}:
                    response = request(path, json={})
                else:
                    response = request(path)
                self.assertEqual(response.status_code, 401, response.text)

    def test_public_health_endpoints_remain_open(self):
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/health").status_code, 200)

    def test_expired_session_is_rejected(self):
        self.assertEqual(self._login().status_code, 200)

        db = self.TestingSessionLocal()
        try:
            session = db.query(models.AuthSession).first()
            session.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
            db.commit()
        finally:
            db.close()

        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 401)
        self.assertEqual(me.json()["detail"], "Session expired")

    def test_authenticated_hosted_zone_crud_regression(self):
        self.assertEqual(self._login().status_code, 200)

        created = self.client.post(
            "/hosted-zones",
            json={
                "name": "auth-test.com",
                "description": "Owned by demo user",
                "zone_type": "public",
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        zone_id = created.json()["id"]

        listed = self.client.get("/hosted-zones")
        self.assertEqual(listed.status_code, 200)
        listed_body = listed.json()
        self.assertEqual(listed_body["total"], 1)
        self.assertEqual(len(listed_body["items"]), 1)
        self.assertIn("created_at", listed_body["items"][0])

        fetched = self.client.get(f"/hosted-zones/{zone_id}")
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()["name"], "auth-test.com")

        updated = self.client.patch(
            f"/hosted-zones/{zone_id}",
            json={"description": "Updated under auth"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["description"], "Updated under auth")

        record = self.client.post(
            f"/hosted-zones/{zone_id}/records",
            json={
                "name": "www.auth-test.com",
                "record_type": "A",
                "value": "192.0.2.50",
                "ttl": 300,
            },
        )
        self.assertEqual(record.status_code, 201, record.text)
        record_id = record.json()["id"]

        records = self.client.get(f"/hosted-zones/{zone_id}/records")
        self.assertEqual(records.status_code, 200)
        records_body = records.json()
        self.assertEqual(records_body["total"], 1)
        self.assertEqual(len(records_body["items"]), 1)
        self.assertIn("created_at", records_body["items"][0])

        deleted_record = self.client.delete(
            f"/hosted-zones/{zone_id}/records/{record_id}"
        )
        self.assertEqual(deleted_record.status_code, 200)

        deleted_zone = self.client.delete(f"/hosted-zones/{zone_id}")
        self.assertEqual(deleted_zone.status_code, 200)

        missing = self.client.get(f"/hosted-zones/{zone_id}")
        self.assertEqual(missing.status_code, 404)


if __name__ == "__main__":
    unittest.main()
