"""
Tests for BIND zone-file parsing and atomic import endpoint.

Uses an in-memory SQLite database so the local route53.db is not modified.
"""

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from bind_import import (
    parse_bind_zone_file,
    set_import_insert_hook,
)
from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password


class BindImportAPITestCase(unittest.TestCase):
    def setUp(self):
        set_import_insert_hook(None)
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
                description="Import test zone",
                zone_type="public",
                owner_id=owner.id,
            )
            db.add(self.zone)
            db.commit()
            db.refresh(self.zone)
            self.zone_id = self.zone.id
        finally:
            db.close()

        login = self.client.post(
            "/auth/login",
            json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
        )
        self.assertEqual(login.status_code, 200, login.text)

    def tearDown(self):
        set_import_insert_hook(None)
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _count_records(self) -> int:
        db = self.TestingSessionLocal()
        try:
            return (
                db.query(models.DNSRecord)
                .filter(models.DNSRecord.zone_id == self.zone_id)
                .count()
            )
        finally:
            db.close()

    def _import(self, zone_file: str):
        return self.client.post(
            f"/hosted-zones/{self.zone_id}/records/import",
            json={"zone_file": zone_file},
        )

    def test_parser_allows_multi_value_same_name_type(self):
        parsed = parse_bind_zone_file(
            """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
www 300 IN A 203.0.113.11
""".strip(),
            "example.com",
        )
        self.assertEqual(len(parsed.conflicts), 0)
        self.assertEqual(len(parsed.records), 2)

    def test_parser_flags_in_file_exact_duplicates(self):
        parsed = parse_bind_zone_file(
            """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
WWW 300 IN A 203.0.113.10
""".strip(),
            "example.com",
        )
        self.assertEqual(len(parsed.conflicts), 1)
        self.assertEqual(len(parsed.records), 1)

    def test_successful_atomic_import(self):
        zone_file = """
$ORIGIN example.com.
$TTL 300
www IN A 203.0.113.10
mail IN MX 10 mail.example.com.
api IN A 203.0.113.20
api IN A 203.0.113.21
""".strip()
        response = self._import(zone_file)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["imported"], 4)
        self.assertEqual(self._count_records(), 4)

        listed = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "203.0.113.10"},
        )
        self.assertEqual(listed.json()["total"], 1)

    def test_existing_duplicate_creates_zero_records(self):
        created = self.client.post(
            f"/hosted-zones/{self.zone_id}/records",
            json={
                "name": "www",
                "record_type": "A",
                "value": "203.0.113.10",
                "ttl": 300,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(self._count_records(), 1)

        zone_file = """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
api 300 IN A 203.0.113.99
""".strip()
        response = self._import(zone_file)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertGreaterEqual(len(body["conflicts"]), 1)
        self.assertEqual(self._count_records(), 1)

    def test_reimport_of_successful_file_conflicts(self):
        zone_file = """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
""".strip()
        first = self._import(zone_file)
        self.assertTrue(first.json()["success"])
        self.assertEqual(self._count_records(), 1)

        second = self._import(zone_file)
        self.assertFalse(second.json()["success"])
        self.assertEqual(second.json()["imported"], 0)
        self.assertEqual(self._count_records(), 1)

    def test_in_file_duplicate_creates_zero_records(self):
        zone_file = """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
www.example.com. 300 IN A 203.0.113.10
api 300 IN A 203.0.113.50
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertGreaterEqual(len(body["conflicts"]), 1)
        self.assertEqual(self._count_records(), 0)

    def test_generate_directive_blocks_import(self):
        zone_file = """
$ORIGIN example.com.
$GENERATE 1-2 host$ IN A 203.0.113.$
www 300 IN A 203.0.113.10
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count_records(), 0)

    def test_simulated_insert_failure_leaves_database_unchanged(self):
        zone_file = """
$ORIGIN example.com.
one 300 IN A 203.0.113.1
two 300 IN A 203.0.113.2
three 300 IN A 203.0.113.3
""".strip()

        def fail_after_second(index, _record):
            if index >= 1:
                raise RuntimeError("simulated insert failure")

        set_import_insert_hook(fail_after_second)
        try:
            response = self._import(zone_file)
        finally:
            set_import_insert_hook(None)

        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertIn("simulated insert failure", body["message"])
        self.assertEqual(self._count_records(), 0)

        # A later successful import still works after the failed attempt.
        retry = self._import(zone_file)
        self.assertTrue(retry.json()["success"], retry.text)
        self.assertEqual(retry.json()["imported"], 3)
        self.assertEqual(self._count_records(), 3)

    def test_trailing_dot_and_case_conflict_with_existing(self):
        created = self.client.post(
            f"/hosted-zones/{self.zone_id}/records",
            json={
                "name": "Mail",
                "record_type": "MX",
                "value": "10 mailhost.example.com",
                "ttl": 300,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)

        zone_file = "mail.example.com. 300 IN MX 10 mailhost.example.com."
        response = self._import(zone_file)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count_records(), 1)

    def test_canonical_import_endpoint_and_body(self):
        """Canonical route is POST /hosted-zones/{id}/records/import with zone_file."""
        from main import app

        paths = {
            route.path
            for route in app.routes
            if hasattr(route, "path") and hasattr(route, "methods")
        }
        self.assertIn("/hosted-zones/{zone_id}/records/import", paths)
        self.assertNotIn("/hosted-zones/{zone_id}/import-zone-file", paths)

        openapi = self.client.get("/openapi.json")
        self.assertEqual(openapi.status_code, 200)
        schema_paths = openapi.json()["paths"]
        self.assertIn("/hosted-zones/{zone_id}/records/import", schema_paths)
        self.assertNotIn("/hosted-zones/{zone_id}/import-zone-file", schema_paths)
        self.assertIn("post", schema_paths["/hosted-zones/{zone_id}/records/import"])

        zone_file = "www 300 IN A 203.0.113.77"
        response = self.client.post(
            f"/hosted-zones/{self.zone_id}/records/import",
            json={"zone_file": zone_file},
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["imported"], 1)
        self.assertEqual(self._count_records(), 1)

        missing_body = self.client.post(
            f"/hosted-zones/{self.zone_id}/records/import",
            json={},
        )
        self.assertEqual(missing_body.status_code, 422)

        removed_path = self.client.post(
            f"/hosted-zones/{self.zone_id}/import-zone-file",
            json={"zone_file": zone_file},
        )
        self.assertEqual(removed_path.status_code, 404)

    def test_mismatched_origin_creates_zero_records(self):
        zone_file = """
$ORIGIN bulk-test.example.com.
$TTL 300
@ IN A 203.0.113.10
www IN A 203.0.113.11
mail IN MX 10 mail.bulk-test.example.com.
www2 IN CNAME @
shop IN CNAME @
""".strip()
        response = self._import(zone_file)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertTrue(
            any("$ORIGIN" in conflict["reason"] for conflict in body["conflicts"]),
            body["conflicts"],
        )
        # CNAME @ must expand under file ORIGIN (no hostname validation noise).
        self.assertFalse(
            any("hostname" in (issue.get("message") or "").lower() for issue in body["issues"]),
            body["issues"],
        )
        self.assertEqual(self._count_records(), 0)

    def test_cname_at_relative_and_absolute_targets(self):
        parsed = parse_bind_zone_file(
            """
$ORIGIN example.com.
; comment and whitespace
www  300  IN  CNAME  @
shop IN CNAME www
cdn IN CNAME cdn.example.com.
""".strip(),
            "example.com",
        )
        self.assertEqual(parsed.conflicts, [])
        self.assertEqual(parsed.issues, [])
        by_name = {record.name: record.value for record in parsed.records}
        self.assertEqual(by_name["www"], "example.com")
        self.assertEqual(by_name["shop"], "www.example.com")
        self.assertEqual(by_name["cdn"], "cdn.example.com.")

    def test_multiple_origin_directives_second_mismatch_clears(self):
        parsed = parse_bind_zone_file(
            """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
$ORIGIN other.example.org.
api 300 IN A 203.0.113.11
""".strip(),
            "example.com",
        )
        self.assertTrue(
            any(conflict.reason.startswith("$ORIGIN") for conflict in parsed.conflicts)
        )
        self.assertEqual(parsed.records, [])

    def test_out_of_zone_absolute_name_creates_zero_records(self):
        zone_file = """
$ORIGIN example.com.
www 300 IN A 203.0.113.10
other.example.org. 300 IN A 198.51.100.10
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertTrue(
            any("outside hosted zone" in c["reason"] for c in body["conflicts"]),
            body["conflicts"],
        )
        self.assertEqual(self._count_records(), 0)

    def test_matching_origin_and_in_zone_names_still_import(self):
        zone_file = """
$ORIGIN Example.COM.
$TTL 300
@ IN A 203.0.113.10
www IN A 203.0.113.11
api.example.com. IN A 203.0.113.12
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertTrue(body["success"], body)
        self.assertEqual(body["imported"], 3)
        self.assertEqual(self._count_records(), 3)

        listed = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        names = sorted(item["name"] for item in listed.json()["items"])
        self.assertEqual(names, ["@", "api", "www"])

    def test_cname_at_imports_successfully_via_api(self):
        """Regression: www-bind CNAME @ must import, not soft-skip."""
        zone_file = """
$ORIGIN example.com.
$TTL 300
bind-test-1 IN A 192.0.2.101
bind-test-2 IN A 192.0.2.102
www-bind IN CNAME @
mail-bind IN MX 10 mail.example.com.
txt-bind IN TXT "CloudSphere BIND test"
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertTrue(body["success"], body)
        self.assertEqual(body["imported"], 5)
        self.assertEqual(self._count_records(), 5)

        listed = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "www-bind"},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["total"], 1)
        record = listed.json()["items"][0]
        self.assertEqual(record["name"], "www-bind")
        self.assertEqual(record["record_type"], "CNAME")
        self.assertEqual(record["value"], "example.com")

    def test_invalid_supported_rr_fails_closed_zero_rows(self):
        # Relative IPs become origin-qualified hostnames; use an illegal label.
        zone_file = """
$ORIGIN example.com.
good 300 IN A 203.0.113.10
bad 300 IN CNAME !!!invalid!!!
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertTrue(body["conflicts"], body)
        self.assertEqual(self._count_records(), 0)

    def test_cname_trailing_dot_is_exact_duplicate(self):
        first = self.client.post(
            f"/hosted-zones/{self.zone_id}/records",
            json={
                "name": "www",
                "record_type": "CNAME",
                "value": "acmecloud.com",
                "ttl": 300,
            },
        )
        self.assertEqual(first.status_code, 201, first.text)
        second = self.client.post(
            f"/hosted-zones/{self.zone_id}/records",
            json={
                "name": "www",
                "record_type": "CNAME",
                "value": "acmecloud.com.",
                "ttl": 300,
            },
        )
        self.assertEqual(second.status_code, 422, second.text)


if __name__ == "__main__":
    unittest.main()
