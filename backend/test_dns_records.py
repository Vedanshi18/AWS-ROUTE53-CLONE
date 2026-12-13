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

    def test_search_by_value_type_ttl_and_case(self):
        self._create_record(
            self.zone_id,
            {
                "name": "web",
                "record_type": "A",
                "value": "203.0.113.10",
                "ttl": 300,
            },
        )
        self._create_record(
            self.zone_id,
            {
                "name": "mail",
                "record_type": "MX",
                "value": "10 mail.example.com",
                "ttl": 600,
            },
        )
        self._create_record(
            self.zone_id,
            {
                "name": "cdn",
                "record_type": "CNAME",
                "value": "target.example.com",
                "ttl": 120,
            },
        )

        by_ip = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "203.0.113.10"},
        )
        self.assertEqual(by_ip.status_code, 200)
        self.assertEqual(by_ip.json()["total"], 1)
        self.assertEqual(by_ip.json()["items"][0]["name"], "web")

        by_type = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "mx"},
        )
        self.assertEqual(by_type.status_code, 200)
        self.assertEqual(by_type.json()["total"], 1)
        self.assertEqual(by_type.json()["items"][0]["record_type"], "MX")

        by_name_case = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "WEB"},
        )
        self.assertEqual(by_name_case.status_code, 200)
        self.assertEqual(by_name_case.json()["total"], 1)

        by_ttl = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "600"},
        )
        self.assertEqual(by_ttl.status_code, 200)
        self.assertEqual(by_ttl.json()["total"], 1)
        self.assertEqual(by_ttl.json()["items"][0]["name"], "mail")

        combined = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "203.0.113", "record_type": "A"},
        )
        self.assertEqual(combined.status_code, 200)
        self.assertEqual(combined.json()["total"], 1)

        combined_miss = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "203.0.113", "record_type": "MX"},
        )
        self.assertEqual(combined_miss.status_code, 200)
        self.assertEqual(combined_miss.json()["total"], 0)

        # Pagination still applies after search filtering.
        paged = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"search": "example.com", "skip": 0, "limit": 1},
        )
        self.assertEqual(paged.status_code, 200)
        body = paged.json()
        self.assertGreaterEqual(body["total"], 2)
        self.assertEqual(len(body["items"]), 1)

        cleared = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        self.assertEqual(cleared.json()["total"], 3)

    def test_exact_duplicate_rejected_multi_value_allowed(self):
        first = self._create_record(
            self.zone_id,
            {
                "name": "www",
                "record_type": "A",
                "value": "203.0.113.10",
                "ttl": 300,
            },
        )
        self.assertEqual(first.status_code, 201)

        # Same name/type, different value — allowed.
        second = self._create_record(
            self.zone_id,
            {
                "name": "www",
                "record_type": "A",
                "value": "203.0.113.11",
                "ttl": 300,
            },
        )
        self.assertEqual(second.status_code, 201, second.text)

        # Multiple MX values — allowed.
        mx1 = self._create_record(
            self.zone_id,
            {
                "name": "@",
                "record_type": "MX",
                "value": "10 mail1.example.com",
                "ttl": 300,
            },
        )
        mx2 = self._create_record(
            self.zone_id,
            {
                "name": "@",
                "record_type": "MX",
                "value": "20 mail2.example.com",
                "ttl": 300,
            },
        )
        self.assertEqual(mx1.status_code, 201, mx1.text)
        self.assertEqual(mx2.status_code, 201, mx2.text)

        # Exact duplicate (case / trailing-dot equivalent) — rejected.
        dup = self._create_record(
            self.zone_id,
            {
                "name": "WWW.example.com.",
                "record_type": "A",
                "value": "203.0.113.10",
                "ttl": 300,
            },
        )
        self.assertEqual(dup.status_code, 422, dup.text)
        self.assertIn("identical", dup.text.lower())

        # Same name/type/value but different TTL is a different record.
        different_ttl = self._create_record(
            self.zone_id,
            {
                "name": "www",
                "record_type": "A",
                "value": "203.0.113.10",
                "ttl": 60,
            },
        )
        self.assertEqual(different_ttl.status_code, 201, different_ttl.text)

    def test_update_cannot_collide_with_existing_exact_duplicate(self):
        a = self._create_record(
            self.zone_id,
            {
                "name": "a1",
                "record_type": "A",
                "value": "203.0.113.1",
                "ttl": 300,
            },
        )
        b = self._create_record(
            self.zone_id,
            {
                "name": "a2",
                "record_type": "A",
                "value": "203.0.113.2",
                "ttl": 300,
            },
        )
        self.assertEqual(a.status_code, 201)
        self.assertEqual(b.status_code, 201)
        record_id = b.json()["id"]

        collide = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{record_id}",
            json={
                "name": "a1",
                "value": "203.0.113.1",
                "ttl": 300,
            },
        )
        self.assertEqual(collide.status_code, 422, collide.text)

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

    def _assert_create_rejected(self, payload, *, fragment=None):
        before = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        before_total = before.json()["total"]
        response = self._create_record(self.zone_id, payload)
        self.assertEqual(response.status_code, 422, response.text)
        if fragment:
            self.assertIn(fragment.lower(), response.text.lower())
        after = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        self.assertEqual(after.json()["total"], before_total)

    def test_invalid_and_valid_a_record_values(self):
        self._assert_create_rejected(
            {
                "name": "bad-a.example.com",
                "record_type": "A",
                "value": "78899",
            },
            fragment="IPv4",
        )
        self._assert_create_rejected(
            {
                "name": "bad-a2.example.com",
                "record_type": "A",
                "value": "999.999.999.999",
            },
            fragment="IPv4",
        )
        ok = self._create_record(
            self.zone_id,
            {
                "name": "ok-a.example.com",
                "record_type": "A",
                "value": "192.0.2.10",
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["value"], "192.0.2.10")

    def test_aaaa_values(self):
        ok = self._create_record(
            self.zone_id,
            {
                "name": "ok-aaaa.example.com",
                "record_type": "AAAA",
                "value": "2001:db8::1",
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self._assert_create_rejected(
            {
                "name": "bad-aaaa.example.com",
                "record_type": "AAAA",
                "value": "gggg::1",
            },
            fragment="IPv6",
        )
        self._assert_create_rejected(
            {
                "name": "bad-aaaa2.example.com",
                "record_type": "AAAA",
                "value": "192.0.2.10",
            },
            fragment="IPv6",
        )

    def test_cname_ns_hostname_values(self):
        for record_type in ("CNAME", "NS"):
            with self.subTest(record_type=record_type):
                self._assert_create_rejected(
                    {
                        "name": f"bad-{record_type.lower()}.example.com",
                        "record_type": record_type,
                        "value": "not a host",
                    },
                    fragment="hostname",
                )
                self._assert_create_rejected(
                    {
                        "name": f"bad-ip-{record_type.lower()}.example.com",
                        "record_type": record_type,
                        "value": "192.0.2.1",
                    },
                    fragment="hostname",
                )
                ok = self._create_record(
                    self.zone_id,
                    {
                        "name": f"ok-{record_type.lower()}.example.com",
                        "record_type": record_type,
                        "value": "ns1.example.com",
                    },
                )
                self.assertEqual(ok.status_code, 201, ok.text)

    def test_txt_mx_ptr_srv_caa_values(self):
        txt_ok = self._create_record(
            self.zone_id,
            {
                "name": "txt.example.com",
                "record_type": "TXT",
                "value": '"v=spf1 include:_spf.example.com ~all"',
            },
        )
        self.assertEqual(txt_ok.status_code, 201, txt_ok.text)

        self._assert_create_rejected(
            {
                "name": "txt-bad.example.com",
                "record_type": "TXT",
                "value": '"unbalanced',
            },
            fragment="quote",
        )

        mx_ok = self._create_record(
            self.zone_id,
            {
                "name": "mx.example.com",
                "record_type": "MX",
                "value": "10 mail.example.com",
            },
        )
        self.assertEqual(mx_ok.status_code, 201, mx_ok.text)
        self._assert_create_rejected(
            {
                "name": "mx-bad.example.com",
                "record_type": "MX",
                "value": "mail.example.com",
            },
            fragment="MX",
        )
        self._assert_create_rejected(
            {
                "name": "mx-bad2.example.com",
                "record_type": "MX",
                "value": "10 mail example.com",
            },
            fragment="MX",
        )

        ptr_ok = self._create_record(
            self.zone_id,
            {
                "name": "ptr.example.com",
                "record_type": "PTR",
                "value": "host.example.com",
            },
        )
        self.assertEqual(ptr_ok.status_code, 201, ptr_ok.text)
        self._assert_create_rejected(
            {
                "name": "ptr-bad.example.com",
                "record_type": "PTR",
                "value": "-bad-.host",
            },
            fragment="hostname",
        )

        srv_ok = self._create_record(
            self.zone_id,
            {
                "name": "srv.example.com",
                "record_type": "SRV",
                "value": "10 5 5060 sip.example.com",
            },
        )
        self.assertEqual(srv_ok.status_code, 201, srv_ok.text)
        self._assert_create_rejected(
            {
                "name": "srv-bad.example.com",
                "record_type": "SRV",
                "value": "10 5 sip.example.com",
            },
            fragment="SRV",
        )

        caa_ok = self._create_record(
            self.zone_id,
            {
                "name": "caa.example.com",
                "record_type": "CAA",
                "value": "0 issue example.com",
            },
        )
        self.assertEqual(caa_ok.status_code, 201, caa_ok.text)
        self._assert_create_rejected(
            {
                "name": "caa-bad.example.com",
                "record_type": "CAA",
                "value": "issue example.com",
            },
            fragment="CAA",
        )

    def test_record_name_relative_fqdn_apex_and_outside(self):
        relative = self._create_record(
            self.zone_id,
            {
                "name": "www",
                "record_type": "A",
                "value": "192.0.2.20",
            },
        )
        self.assertEqual(relative.status_code, 201, relative.text)
        self.assertEqual(relative.json()["name"], "www")

        # Second zone-style relative label without dots.
        other_zone = self.client.post(
            "/hosted-zones",
            json={"name": "org.in", "description": "relative label zone"},
        )
        self.assertEqual(other_zone.status_code, 201, other_zone.text)
        org_zone_id = other_zone.json()["id"]
        abhj = self._create_record(
            org_zone_id,
            {
                "name": "abhj",
                "record_type": "A",
                "value": "192.0.2.21",
            },
        )
        self.assertEqual(abhj.status_code, 201, abhj.text)

        fqdn = self._create_record(
            self.zone_id,
            {
                "name": "api.example.com",
                "record_type": "A",
                "value": "192.0.2.22",
            },
        )
        self.assertEqual(fqdn.status_code, 201, fqdn.text)

        apex_at = self._create_record(
            self.zone_id,
            {
                "name": "@",
                "record_type": "A",
                "value": "192.0.2.23",
            },
        )
        self.assertEqual(apex_at.status_code, 201, apex_at.text)

        apex_name = self._create_record(
            self.zone_id,
            {
                "name": "example.com",
                "record_type": "TXT",
                "value": "apex-ok",
            },
        )
        self.assertEqual(apex_name.status_code, 201, apex_name.text)

        # Absolute (trailing-dot) name outside the zone is rejected.
        self._assert_create_rejected(
            {
                "name": "www.other.com.",
                "record_type": "A",
                "value": "192.0.2.24",
            },
            fragment="hosted zone",
        )
        # Relative multi-label that looks like another domain is kept in-zone.
        relative_other = self._create_record(
            self.zone_id,
            {
                "name": "www.other.com",
                "record_type": "A",
                "value": "192.0.2.24",
            },
        )
        self.assertEqual(relative_other.status_code, 201, relative_other.text)

        self._assert_create_rejected(
            {
                "name": "bad name!",
                "record_type": "A",
                "value": "192.0.2.25",
            },
            fragment="invalid",
        )

    def test_update_rejects_invalid_value_without_saving(self):
        created = self._create_record(
            self.zone_id,
            {
                "name": "patch-me.example.com",
                "record_type": "A",
                "value": "192.0.2.30",
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        record_id = created.json()["id"]

        bad = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{record_id}",
            json={"value": "78899"},
        )
        self.assertEqual(bad.status_code, 422, bad.text)

        fetched = self.client.get(
            f"/hosted-zones/{self.zone_id}/records/{record_id}"
        )
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()["value"], "192.0.2.30")

    def test_multi_label_relative_and_srv_owner_names(self):
        api_v1 = self._create_record(
            self.zone_id,
            {
                "name": "api.v1",
                "record_type": "A",
                "value": "192.0.2.40",
            },
        )
        self.assertEqual(api_v1.status_code, 201, api_v1.text)
        self.assertEqual(api_v1.json()["name"], "api.v1")

        sip = self._create_record(
            self.zone_id,
            {
                "name": "_sip._tcp",
                "record_type": "SRV",
                "value": "10 5 5060 sip.example.com",
            },
        )
        self.assertEqual(sip.status_code, 201, sip.text)
        self.assertEqual(sip.json()["name"], "_sip._tcp")

        fqdn = self._create_record(
            self.zone_id,
            {
                "name": "api.v1.example.com",
                "record_type": "A",
                "value": "192.0.2.41",
            },
        )
        self.assertEqual(fqdn.status_code, 201, fqdn.text)

    def test_wildcard_and_trailing_dot_names(self):
        star = self._create_record(
            self.zone_id,
            {
                "name": "*",
                "record_type": "A",
                "value": "192.0.2.50",
            },
        )
        self.assertEqual(star.status_code, 201, star.text)

        star_fqdn = self._create_record(
            self.zone_id,
            {
                "name": "*.example.com",
                "record_type": "A",
                "value": "192.0.2.51",
            },
        )
        self.assertEqual(star_fqdn.status_code, 201, star_fqdn.text)

        trailing_ok = self._create_record(
            self.zone_id,
            {
                "name": "trail.example.com.",
                "record_type": "A",
                "value": "192.0.2.52",
            },
        )
        self.assertEqual(trailing_ok.status_code, 201, trailing_ok.text)
        self.assertEqual(trailing_ok.json()["name"], "trail.example.com.")

        self._assert_create_rejected(
            {
                "name": "evil.com.",
                "record_type": "A",
                "value": "192.0.2.53",
            },
            fragment="hosted zone",
        )

    def test_empty_labels_and_invalid_characters(self):
        self._assert_create_rejected(
            {
                "name": "a..b.example.com",
                "record_type": "A",
                "value": "192.0.2.60",
            },
            fragment="invalid",
        )
        self._assert_create_rejected(
            {
                "name": "bad!.example.com",
                "record_type": "A",
                "value": "192.0.2.61",
            },
            fragment="invalid",
        )
        self._assert_create_rejected(
            {
                "name": "-leading.example.com",
                "record_type": "A",
                "value": "192.0.2.62",
            },
            fragment="invalid",
        )

    def test_ipv6_scoped_and_leading_zero_ipv4(self):
        ok = self._create_record(
            self.zone_id,
            {
                "name": "v6ok.example.com",
                "record_type": "AAAA",
                "value": "2001:db8::1",
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["value"], "2001:db8::1")

        mapped = self._create_record(
            self.zone_id,
            {
                "name": "v6map.example.com",
                "record_type": "AAAA",
                "value": "::ffff:192.0.2.1",
            },
        )
        self.assertEqual(mapped.status_code, 201, mapped.text)

        self._assert_create_rejected(
            {
                "name": "v6scope.example.com",
                "record_type": "AAAA",
                "value": "fe80::1%eth0",
            },
            fragment="zone/interface",
        )
        self._assert_create_rejected(
            {
                "name": "v6bad.example.com",
                "record_type": "AAAA",
                "value": "2001:db8::gggg",
            },
            fragment="IPv6",
        )
        self._assert_create_rejected(
            {
                "name": "v4lead.example.com",
                "record_type": "A",
                "value": "01.2.3.4",
            },
            fragment="leading zeros",
        )

    def test_null_mx_supported(self):
        ok = self._create_record(
            self.zone_id,
            {
                "name": "nullmx.example.com",
                "record_type": "MX",
                "value": "0 .",
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["value"], "0 .")

        self._assert_create_rejected(
            {
                "name": "badmx.example.com",
                "record_type": "MX",
                "value": "0",
            },
            fragment="MX",
        )

    def test_ttl_only_patch_preserves_name_and_value(self):
        created = self._create_record(
            self.zone_id,
            {
                "name": "ttl-only.example.com",
                "record_type": "AAAA",
                "value": "2001:db8::10",
                "ttl": 300,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        record_id = created.json()["id"]
        original_name = created.json()["name"]
        original_value = created.json()["value"]

        patched = self.client.patch(
            f"/hosted-zones/{self.zone_id}/records/{record_id}",
            json={"ttl": 120},
        )
        self.assertEqual(patched.status_code, 200, patched.text)
        body = patched.json()
        self.assertEqual(body["ttl"], 120)
        self.assertEqual(body["name"], original_name)
        self.assertEqual(body["value"], original_value)
        self.assertEqual(body["record_type"], "AAAA")


if __name__ == "__main__":
    unittest.main()
