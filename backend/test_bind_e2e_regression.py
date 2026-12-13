"""
Isolated-DB end-to-end regression for BIND import, ownership, atomicity,
and the alias-one / alias-two / www sample that previously imported 2 of 3.
"""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from bind_import import parse_bind_zone_file, set_import_insert_hook
from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password

THREE_RECORD_FILE = """
$ORIGIN org.in.
$TTL 300

alias-one IN CNAME @
alias-two IN CNAME www
www IN A 192.0.2.60
""".strip()


class BindE2ERegressionTestCase(unittest.TestCase):
    def setUp(self):
        set_import_insert_hook(None)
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
            owner = models.User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
            )
            db.add(owner)
            db.flush()
            zone = models.HostedZone(
                name="org.in",
                description="e2e",
                zone_type="public",
                owner_id=owner.id,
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
        set_import_insert_hook(None)
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _count(self) -> int:
        listed = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        return listed.json()["total"]

    def _import(self, zone_file: str):
        return self.client.post(
            f"/hosted-zones/{self.zone_id}/records/import",
            json={"zone_file": zone_file},
        )

    def test_parser_and_api_agree_on_three_record_sample(self):
        parsed = parse_bind_zone_file(THREE_RECORD_FILE, "org.in")
        self.assertEqual(len(parsed.conflicts), 0)
        self.assertEqual(len(parsed.issues), 0)
        self.assertEqual(len(parsed.records), 3)
        by_name = {r.name: r for r in parsed.records}
        self.assertEqual(by_name["alias-one"].value, "org.in")
        self.assertEqual(by_name["alias-two"].value, "www.org.in")
        self.assertEqual(by_name["www"].value, "192.0.2.60")

        response = self._import(THREE_RECORD_FILE)
        body = response.json()
        self.assertTrue(body["success"], body)
        self.assertEqual(body["imported"], 3)
        self.assertEqual(body["imported"], len(parsed.records))
        self.assertEqual(self._count(), 3)

        listed = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"limit": 50},
        )
        items = {item["name"]: item for item in listed.json()["items"]}
        self.assertEqual(items["alias-one"]["record_type"], "CNAME")
        self.assertEqual(items["alias-one"]["value"], "org.in")
        self.assertEqual(items["alias-two"]["value"], "www.org.in")
        self.assertEqual(items["www"]["value"], "192.0.2.60")

    def test_mismatched_origin_zero_rows(self):
        before = self._count()
        response = self._import(
            """
$ORIGIN bulk-test.example.com.
alias-one IN CNAME @
www IN A 192.0.2.60
""".strip()
        )
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count(), before)

    def test_invalid_ipv4_zero_rows(self):
        response = self._import(
            """
$ORIGIN org.in.
good IN A 192.0.2.10
bad IN A 999.0.0.1
""".strip()
        )
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count(), 0)

    def test_exact_duplicate_import_zero_rows(self):
        first = self._import(THREE_RECORD_FILE)
        self.assertTrue(first.json()["success"])
        second = self._import(THREE_RECORD_FILE)
        body = second.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count(), 3)

    def test_atomic_rollback_on_mid_insert_failure(self):
        def fail_after_first(index, _record):
            if index >= 1:
                raise RuntimeError("simulated mid-insert failure")

        set_import_insert_hook(fail_after_first)
        try:
            response = self._import(THREE_RECORD_FILE)
        finally:
            set_import_insert_hook(None)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["imported"], 0)
        self.assertEqual(self._count(), 0)

    def test_mx_srv_target_expansion(self):
        parsed = parse_bind_zone_file(
            """
$ORIGIN org.in.
mail IN MX 10 mailhost
_sip._tcp IN SRV 10 5 5060 sip
ns1 IN NS ns
ptr IN PTR host
""".strip(),
            "org.in",
        )
        self.assertEqual(parsed.conflicts, [])
        by_name = {r.name: r for r in parsed.records}
        self.assertEqual(by_name["mail"].value, "10 mailhost.org.in")
        self.assertEqual(by_name["_sip._tcp"].value, "10 5 5060 sip.org.in")
        self.assertEqual(by_name["ns1"].value, "ns.org.in")
        self.assertEqual(by_name["ptr"].value, "host.org.in")

    def test_all_supported_types_roundtrip(self):
        zone_file = """
$ORIGIN org.in.
$TTL 300
a1 IN A 192.0.2.1
aaaa1 IN AAAA 2001:db8::1
c1 IN CNAME @
t1 IN TXT "hello"
m1 IN MX 10 mail.org.in.
n1 IN NS ns.org.in.
p1 IN PTR host.org.in.
_sip._tcp IN SRV 1 2 3 target.org.in.
caa1 IN CAA 0 issue "letsencrypt.org"
""".strip()
        response = self._import(zone_file)
        body = response.json()
        self.assertTrue(body["success"], body)
        self.assertEqual(body["imported"], 9)
        self.assertEqual(self._count(), 9)

    def test_session_me_after_login_and_logout(self):
        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 200)
        self.client.post("/auth/logout")
        me2 = self.client.get("/auth/me")
        self.assertEqual(me2.status_code, 401)

    def test_openapi_canonical_import_path(self):
        openapi = self.client.get("/openapi.json")
        paths = openapi.json()["paths"]
        self.assertIn("/hosted-zones/{zone_id}/records/import", paths)
        self.assertIn("post", paths["/hosted-zones/{zone_id}/records/import"])


if __name__ == "__main__":
    unittest.main()
