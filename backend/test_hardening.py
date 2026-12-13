"""
Phase 3 backend hardening tests: pagination, filters, sorting, FK/cascade.

Uses an in-memory SQLite database so the local route53.db is not modified.
Run from the backend folder:

    .venv\\Scripts\\python.exe -m unittest test_auth.py test_dns_records.py test_hardening.py -v
"""

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password


class BackendHardeningTestCase(unittest.TestCase):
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
            other = models.User(
                email="other@route53.local",
                password_hash=hash_password("other123"),
            )
            db.add_all([self.user, other])
            db.flush()

            zones = [
                models.HostedZone(
                    name="alpha.com",
                    description="A",
                    zone_type="public",
                    is_active=True,
                    owner_id=self.user.id,
                ),
                models.HostedZone(
                    name="beta.com",
                    description="B",
                    zone_type="private",
                    is_active=True,
                    owner_id=self.user.id,
                ),
                models.HostedZone(
                    name="gamma.com",
                    description="C",
                    zone_type="public",
                    is_active=False,
                    owner_id=self.user.id,
                ),
                models.HostedZone(
                    name="other-owner.com",
                    description="Not mine",
                    zone_type="public",
                    is_active=True,
                    owner_id=other.id,
                ),
            ]
            db.add_all(zones)
            db.commit()
            for zone in zones:
                db.refresh(zone)
            self.zone_alpha = zones[0]
            self.zone_beta = zones[1]
            self.zone_gamma = zones[2]
        finally:
            db.close()

        login = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
        )
        self.assertEqual(login.status_code, 200, login.text)

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()

    def test_sqlite_foreign_keys_are_enabled(self):
        with self.engine.connect() as connection:
            enabled = connection.execute(text("PRAGMA foreign_keys")).scalar()
        self.assertEqual(enabled, 1)

    def test_hosted_zone_pagination_and_filters(self):
        response = self.client.get(
            "/hosted-zones",
            params={"zone_type": "public", "skip": 0, "limit": 1},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["total"], 2)
        self.assertEqual(body["skip"], 0)
        self.assertEqual(body["limit"], 1)
        self.assertEqual(len(body["items"]), 1)
        self.assertTrue(all(item["zone_type"] == "public" for item in body["items"]))

        inactive = self.client.get(
            "/hosted-zones",
            params={"is_active": False},
        )
        self.assertEqual(inactive.status_code, 200)
        inactive_body = inactive.json()
        self.assertEqual(inactive_body["total"], 1)
        self.assertEqual(inactive_body["items"][0]["name"], "gamma.com")

        searched = self.client.get(
            "/hosted-zones",
            params={"search": "beta", "zone_type": "private"},
        )
        self.assertEqual(searched.status_code, 200)
        searched_body = searched.json()
        self.assertEqual(searched_body["total"], 1)
        self.assertEqual(searched_body["items"][0]["name"], "beta.com")

    def test_hosted_zone_sorting_and_invalid_sort(self):
        response = self.client.get(
            "/hosted-zones",
            params={"sort_by": "name", "sort_order": "desc"},
        )
        self.assertEqual(response.status_code, 200)
        names = [item["name"] for item in response.json()["items"]]
        self.assertEqual(names, sorted(names, reverse=True))

        invalid = self.client.get(
            "/hosted-zones",
            params={"sort_by": "owner_id"},
        )
        self.assertEqual(invalid.status_code, 422)

        invalid_order = self.client.get(
            "/hosted-zones",
            params={"sort_order": "sideways"},
        )
        self.assertEqual(invalid_order.status_code, 422)

    def test_hosted_zone_blank_name_rejected_and_created_at_present(self):
        blank = self.client.post(
            "/hosted-zones",
            json={"name": "   ", "zone_type": "public"},
        )
        self.assertEqual(blank.status_code, 422)

        created = self.client.post(
            "/hosted-zones",
            json={"name": "  created.at.example.com  ", "zone_type": "public"},
        )
        self.assertEqual(created.status_code, 201)
        body = created.json()
        self.assertEqual(body["name"], "created.at.example.com")
        self.assertIn("created_at", body)
        self.assertIsNotNone(body["created_at"])

    def test_dns_record_filter_pagination_sort_and_cascade(self):
        zone_id = self.zone_alpha.id
        payloads = [
            {
                "name": "a.alpha.com",
                "record_type": "A",
                "value": "192.0.2.1",
            },
            {
                "name": "b.alpha.com",
                "record_type": "TXT",
                "value": "hello",
            },
            {
                "name": "c.alpha.com",
                "record_type": "A",
                "value": "192.0.2.2",
            },
        ]
        for payload in payloads:
            created = self.client.post(
                f"/hosted-zones/{zone_id}/records",
                json=payload,
            )
            self.assertEqual(created.status_code, 201, created.text)
            self.assertIn("created_at", created.json())

        filtered = self.client.get(
            f"/hosted-zones/{zone_id}/records",
            params={"record_type": "A", "limit": 1, "skip": 0},
        )
        self.assertEqual(filtered.status_code, 200)
        filtered_body = filtered.json()
        self.assertEqual(filtered_body["total"], 2)
        self.assertEqual(filtered_body["limit"], 1)
        self.assertEqual(len(filtered_body["items"]), 1)
        self.assertEqual(filtered_body["items"][0]["record_type"], "A")

        sorted_records = self.client.get(
            f"/hosted-zones/{zone_id}/records",
            params={"sort_by": "name", "sort_order": "asc"},
        )
        names = [item["name"] for item in sorted_records.json()["items"]]
        self.assertEqual(names, sorted(names))

        invalid_type = self.client.get(
            f"/hosted-zones/{zone_id}/records",
            params={"record_type": "BAD"},
        )
        self.assertEqual(invalid_type.status_code, 422)

        deleted = self.client.delete(f"/hosted-zones/{zone_id}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(
            deleted.json()["message"],
            "Hosted zone deleted successfully",
        )

        db = self.TestingSessionLocal()
        try:
            self.assertIsNone(
                db.query(models.HostedZone).filter(
                    models.HostedZone.id == zone_id
                ).first()
            )
            self.assertEqual(
                db.query(models.DNSRecord).filter(
                    models.DNSRecord.zone_id == zone_id
                ).count(),
                0,
            )
        finally:
            db.close()

    def test_owner_scoping_hides_other_users_zones(self):
        response = self.client.get("/hosted-zones")
        self.assertEqual(response.status_code, 200)
        names = {item["name"] for item in response.json()["items"]}
        self.assertNotIn("other-owner.com", names)
        self.assertEqual(response.json()["total"], 3)

    def test_owner_scoping_returns_404_for_other_users_zone_by_id(self):
        """IDOR: foreign zone IDs must not leak via get/update/delete."""
        db = self.TestingSessionLocal()
        try:
            foreign = (
                db.query(models.HostedZone)
                .filter(models.HostedZone.name == "other-owner.com")
                .one()
            )
            foreign_id = foreign.id
        finally:
            db.close()

        get_response = self.client.get(f"/hosted-zones/{foreign_id}")
        self.assertEqual(get_response.status_code, 404, get_response.text)

        patch_response = self.client.patch(
            f"/hosted-zones/{foreign_id}",
            json={"description": "should-not-apply"},
        )
        self.assertEqual(patch_response.status_code, 404, patch_response.text)

        delete_response = self.client.delete(f"/hosted-zones/{foreign_id}")
        self.assertEqual(delete_response.status_code, 404, delete_response.text)

        db = self.TestingSessionLocal()
        try:
            still_there = (
                db.query(models.HostedZone)
                .filter(models.HostedZone.name == "other-owner.com")
                .one_or_none()
            )
            self.assertIsNotNone(still_there)
            self.assertEqual(still_there.description, "Not mine")
        finally:
            db.close()

    def test_pagination_limit_bounds(self):
        too_high = self.client.get("/hosted-zones", params={"limit": 101})
        self.assertEqual(too_high.status_code, 422)

        too_low = self.client.get("/hosted-zones", params={"limit": 0})
        self.assertEqual(too_low.status_code, 422)


if __name__ == "__main__":
    unittest.main()
