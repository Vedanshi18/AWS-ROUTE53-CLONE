"""CNAME exclusivity: owner cannot coexist with other types (or another CNAME)."""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from bind_import import find_conflicts_with_existing, parse_bind_zone_file
from database import Base, enable_sqlite_foreign_keys, get_db
from dns_validation import cname_exclusivity_conflict_reason
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password
import models


class CnameExclusivityUnitTest(unittest.TestCase):
    def test_a_and_cname_conflict_both_orders(self):
        self.assertIsNotNone(
            cname_exclusivity_conflict_reason(
                name="api",
                record_type="CNAME",
                zone_name="example.com",
                other_name="api",
                other_type="A",
            )
        )
        self.assertIsNotNone(
            cname_exclusivity_conflict_reason(
                name="api",
                record_type="A",
                zone_name="example.com",
                other_name="api",
                other_type="CNAME",
            )
        )

    def test_case_and_apex_normalization(self):
        reason = cname_exclusivity_conflict_reason(
            name="API.Example.COM.",
            record_type="CNAME",
            zone_name="example.com",
            other_name="api",
            other_type="TXT",
        )
        self.assertIsNotNone(reason)

        apex = cname_exclusivity_conflict_reason(
            name="@",
            record_type="CNAME",
            zone_name="example.com",
            other_name="example.com.",
            other_type="A",
        )
        self.assertIsNotNone(apex)

    def test_different_owners_do_not_conflict(self):
        self.assertIsNone(
            cname_exclusivity_conflict_reason(
                name="api",
                record_type="CNAME",
                zone_name="example.com",
                other_name="www",
                other_type="A",
            )
        )


class CnameExclusivityApiTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        enable_sqlite_foreign_keys(self.engine)
        self.Session = sessionmaker(
            autocommit=False, autoflush=False, bind=self.engine
        )
        Base.metadata.create_all(bind=self.engine)

        def override_get_db():
            db = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)

        db = self.Session()
        try:
            user = models.User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            zone = models.HostedZone(
                name="example.com",
                zone_type="public",
                description="cname exclusivity",
                owner_id=user.id,
            )
            db.add(zone)
            db.commit()
            db.refresh(zone)
            self.zone_id = zone.id
        finally:
            db.close()

        login = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
        )
        self.assertEqual(login.status_code, 200)

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()

    def _create(self, payload: dict):
        return self.client.post(
            f"/hosted-zones/{self.zone_id}/records",
            json=payload,
        )

    def test_a_then_cname_rejected(self):
        a = self._create(
            {
                "name": "api",
                "record_type": "A",
                "value": "192.0.2.20",
                "ttl": 300,
            }
        )
        self.assertEqual(a.status_code, 201, a.text)
        cname = self._create(
            {
                "name": "api",
                "record_type": "CNAME",
                "value": "target.google.com",
                "ttl": 300,
            }
        )
        self.assertEqual(cname.status_code, 422, cname.text)
        self.assertIn("CNAME", cname.text)

    def test_cname_then_a_rejected(self):
        cname = self._create(
            {
                "name": "api",
                "record_type": "CNAME",
                "value": "target.google.com",
                "ttl": 300,
            }
        )
        self.assertEqual(cname.status_code, 201, cname.text)
        a = self._create(
            {
                "name": "api",
                "record_type": "A",
                "value": "192.0.2.20",
                "ttl": 300,
            }
        )
        self.assertEqual(a.status_code, 422, a.text)

    def test_aaaa_and_txt_conflict_with_cname(self):
        cname = self._create(
            {
                "name": "svc",
                "record_type": "CNAME",
                "value": "target.google.com",
                "ttl": 300,
            }
        )
        self.assertEqual(cname.status_code, 201, cname.text)

        aaaa = self._create(
            {
                "name": "svc",
                "record_type": "AAAA",
                "value": "2001:db8::1",
                "ttl": 300,
            }
        )
        self.assertEqual(aaaa.status_code, 422, aaaa.text)

        txt = self._create(
            {
                "name": "svc",
                "record_type": "TXT",
                "value": '"hello"',
                "ttl": 300,
            }
        )
        self.assertEqual(txt.status_code, 422, txt.text)

    def test_multiple_cname_values_at_same_owner_rejected(self):
        first = self._create(
            {
                "name": "alias",
                "record_type": "CNAME",
                "value": "one.example.net",
                "ttl": 300,
            }
        )
        self.assertEqual(first.status_code, 201, first.text)
        second = self._create(
            {
                "name": "alias",
                "record_type": "CNAME",
                "value": "two.example.net",
                "ttl": 60,
            }
        )
        self.assertEqual(second.status_code, 422, second.text)

    def test_edit_existing_cname_allowed_and_move_blocked(self):
        a = self._create(
            {
                "name": "api",
                "record_type": "A",
                "value": "192.0.2.20",
                "ttl": 300,
            }
        )
        self.assertEqual(a.status_code, 201, a.text)
        cname = self._create(
            {
                "name": "www",
                "record_type": "CNAME",
                "value": "target.google.com",
                "ttl": 300,
            }
        )
        self.assertEqual(cname.status_code, 201, cname.text)
        cname_id = cname.json()["id"]

        # Editing value/TTL of the CNAME itself is fine.
        patch = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{cname_id}",
            json={"value": "cdn.example.net", "ttl": 60},
        )
        self.assertEqual(patch.status_code, 200, patch.text)
        self.assertEqual(patch.json()["value"], "cdn.example.net")

        # Renaming onto an owner that already has an A must fail.
        move = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{cname_id}",
            json={"name": "API"},
        )
        self.assertEqual(move.status_code, 422, move.text)

    def test_valid_external_cname_target_allowed(self):
        response = self._create(
            {
                "name": "cdn",
                "record_type": "CNAME",
                "value": "target.google.com",
                "ttl": 300,
            }
        )
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["value"], "target.google.com")

    def test_bind_in_file_and_existing_cname_conflicts_are_atomic(self):
        # Seed an A at api so import of CNAME conflicts against existing.
        seed = self._create(
            {
                "name": "api",
                "record_type": "A",
                "value": "192.0.2.20",
                "ttl": 300,
            }
        )
        self.assertEqual(seed.status_code, 201, seed.text)
        before = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        before_total = before.json()["total"]

        zone_file = """
$ORIGIN example.com.
$TTL 300
www IN A 192.0.2.30
www IN CNAME target.google.com.
api IN CNAME other.example.net.
fresh IN A 192.0.2.40
""".strip()
        parsed = parse_bind_zone_file(zone_file, "example.com")
        self.assertTrue(
            any("CNAME" in c.reason for c in parsed.conflicts),
            parsed.conflicts,
        )

        # In-file A+CNAME at www should block; records that conflict are not kept
        # in the accepted list for import when conflicts exist at parse time.
        import_response = self.client.post(
            f"/hosted-zones/{self.zone_id}/records/import",
            json={"zone_file": zone_file},
        )
        self.assertEqual(import_response.status_code, 200, import_response.text)
        body = import_response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body.get("imported", 0), 0)
        self.assertTrue(body["conflicts"], body)

        after = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        self.assertEqual(after.json()["total"], before_total)

        # Existing-vs-import CNAME exclusivity helper.
        ok_file = """
$ORIGIN example.com.
$TTL 300
api IN CNAME target.google.com.
""".strip()
        only_cname = parse_bind_zone_file(ok_file, "example.com")
        self.assertEqual(only_cname.conflicts, [])
        db = self.Session()
        try:
            existing = (
                db.query(models.DNSRecord)
                .filter(models.DNSRecord.zone_id == self.zone_id)
                .all()
            )
            conflicts = find_conflicts_with_existing(
                only_cname.records, existing, "example.com"
            )
        finally:
            db.close()
        self.assertTrue(conflicts)
        self.assertTrue(any("CNAME" in c.reason for c in conflicts), conflicts)


if __name__ == "__main__":
    unittest.main()
