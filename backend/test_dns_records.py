"""
Automated API tests for DNS Record CRUD.

Uses an in-memory SQLite database so the local route53.db is not modified.
Requires httpx (used by FastAPI/Starlette TestClient).
Run from the backend folder:

    .venv\\Scripts\\python.exe -m unittest test_dns_records.py -v
"""

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password


RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA"]

SAMPLE_VALUES = {
    "A": "192.0.2.1",
    "AAAA": "2001:db8::1",
    "CNAME": "www.example.com",
    "TXT": "v=spf1 include:_spf.example.com ~all",
    "MX": "10 mail.example.com",
    "NS": "ns1.example.com",
    "PTR": "host.example.com",
    "SRV": "10 5 5060 sip.example.com",
    "CAA": "0 issue example.com",
}


class DNSRecordAPITestCase(unittest.TestCase):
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
            owner = models.User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
            )
            db.add(owner)
            db.flush()

            self.zone = models.HostedZone(
                name="example.com",
                description="Test zone",
                zone_type="public",
                owner_id=owner.id,
            )
            self.other_zone = models.HostedZone(
                name="other.com",
                description="Second zone",
                zone_type="public",
                owner_id=owner.id,
            )
            db.add_all([self.zone, self.other_zone])
            db.commit()
            db.refresh(self.zone)
            db.refresh(self.other_zone)
            self.zone_id = self.zone.id
            self.other_zone_id = self.other_zone.id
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

    def _create_record(self, zone_id, payload):
        return self.client.post(
            f"/hosted-zones/{zone_id}/records",
            json=payload,
        )

    def test_create_all_nine_record_types(self):
        for record_type in RECORD_TYPES:
            with self.subTest(record_type=record_type):
                response = self._create_record(
                    self.zone_id,
                    {
                        "name": f"{record_type.lower()}.example.com",
                        "record_type": record_type,
                        "value": SAMPLE_VALUES[record_type],
                        "ttl": 300,
                    },
                )
                self.assertEqual(response.status_code, 201, response.text)
                body = response.json()
                self.assertEqual(body["record_type"], record_type)
                self.assertEqual(body["zone_id"], self.zone_id)
                self.assertIn("id", body)

    def test_create_persists_in_database(self):
        response = self._create_record(
            self.zone_id,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "192.0.2.10",
                "ttl": 60,
            },
        )
        self.assertEqual(response.status_code, 201)
        record_id = response.json()["id"]

        db = self.TestingSessionLocal()
        try:
            saved = db.query(models.DNSRecord).filter(
                models.DNSRecord.id == record_id
            ).first()
            self.assertIsNotNone(saved)
            self.assertEqual(saved.name, "www.example.com")
            self.assertEqual(saved.record_type, "A")
            self.assertEqual(saved.value, "192.0.2.10")
            self.assertEqual(saved.ttl, 60)
            self.assertEqual(saved.zone_id, self.zone_id)
        finally:
            db.close()

    def test_list_and_search_records(self):
        self._create_record(
            self.zone_id,
            {
                "name": "api.example.com",
                "record_type": "A",
                "value": "192.0.2.2",
            },
        )
        self._create_record(
            self.zone_id,
            {
                "name": "mail.example.com",
                "record_type": "MX",
                "value": "10 mail.example.com",
            },
        )

        listed = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        self.assertEqual(listed.status_code, 200)
        listed_body = listed.json()
        self.assertEqual(listed_body["total"], 2)
        self.assertEqual(len(listed_body["items"]), 2)

        searched = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "mail"},
        )
        self.assertEqual(searched.status_code, 200)
        searched_body = searched.json()
        self.assertEqual(searched_body["total"], 1)
        self.assertEqual(len(searched_body["items"]), 1)
        self.assertEqual(searched_body["items"][0]["name"], "mail.example.com")

    def test_get_update_and_delete_record(self):
        created = self._create_record(
            self.zone_id,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "192.0.2.3",
                "ttl": 300,
            },
        )
        record_id = created.json()["id"]

        fetched = self.client.get(
            f"/hosted-zones/{self.zone_id}/records/{record_id}"
        )
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()["value"], "192.0.2.3")

        updated = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{record_id}",
            json={
                "name": "cdn.example.com",
                "record_type": "CNAME",
                "value": "target.example.com",
                "ttl": 120,
            },
        )
        self.assertEqual(updated.status_code, 200)
        body = updated.json()
        self.assertEqual(body["name"], "cdn.example.com")
        self.assertEqual(body["record_type"], "CNAME")
        self.assertEqual(body["value"], "target.example.com")
        self.assertEqual(body["ttl"], 120)

        deleted = self.client.delete(
            f"/hosted-zones/{self.zone_id}/records/{record_id}"
        )
        self.assertEqual(deleted.status_code, 200)

        missing = self.client.get(
            f"/hosted-zones/{self.zone_id}/records/{record_id}"
        )
        self.assertEqual(missing.status_code, 404)

        db = self.TestingSessionLocal()
        try:
            self.assertIsNone(
                db.query(models.DNSRecord).filter(
                    models.DNSRecord.id == record_id
                ).first()
            )
        finally:
            db.close()

    def test_invalid_record_type_rejected(self):
        response = self._create_record(
            self.zone_id,
            {
                "name": "bad.example.com",
                "record_type": "INVALID",
                "value": "192.0.2.1",
            },
        )
        self.assertEqual(response.status_code, 422)

    def test_blank_and_negative_inputs_rejected(self):
        blank_name = self._create_record(
            self.zone_id,
            {
                "name": "   ",
                "record_type": "A",
                "value": "192.0.2.1",
            },
        )
        self.assertEqual(blank_name.status_code, 422)

        blank_value = self._create_record(
            self.zone_id,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "   ",
            },
        )
        self.assertEqual(blank_value.status_code, 422)

        negative_ttl = self._create_record(
            self.zone_id,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "192.0.2.1",
                "ttl": -1,
            },
        )
        self.assertEqual(negative_ttl.status_code, 422)

    def test_zone_not_found_returns_404(self):
        response = self._create_record(
            99999,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "192.0.2.1",
            },
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["detail"], "Hosted zone not found")

        listed = self.client.get("/hosted-zones/99999/records")
        self.assertEqual(listed.status_code, 404)

    def test_record_not_accessible_via_wrong_zone(self):
        created = self._create_record(
            self.zone_id,
            {
                "name": "secure.example.com",
                "record_type": "A",
                "value": "192.0.2.4",
            },
        )
        record_id = created.json()["id"]

        wrong_get = self.client.get(
            f"/hosted-zones/{self.other_zone_id}/records/{record_id}"
        )
        self.assertEqual(wrong_get.status_code, 404)
        self.assertEqual(wrong_get.json()["detail"], "DNS record not found")

        wrong_patch = self.client.patch(
            f"/hosted-zones/{self.other_zone_id}/records/{record_id}",
            json={"ttl": 10},
        )
        self.assertEqual(wrong_patch.status_code, 404)

        wrong_delete = self.client.delete(
            f"/hosted-zones/{self.other_zone_id}/records/{record_id}"
        )
        self.assertEqual(wrong_delete.status_code, 404)

        still_there = self.client.get(
            f"/hosted-zones/{self.zone_id}/records/{record_id}"
        )
        self.assertEqual(still_there.status_code, 200)

    def test_update_invalid_type_rejected(self):
        created = self._create_record(
            self.zone_id,
            {
                "name": "www.example.com",
                "record_type": "A",
                "value": "192.0.2.5",
            },
        )
        record_id = created.json()["id"]

        response = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{record_id}",
            json={"record_type": "NOPE"},
        )
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
