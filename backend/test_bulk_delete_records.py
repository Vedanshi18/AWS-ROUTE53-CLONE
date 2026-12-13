"""Bulk delete across more than one page of DNS records."""

import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, enable_sqlite_foreign_keys, get_db
import models
from main import DEMO_EMAIL, DEMO_PASSWORD, app, hash_password


class BulkDeleteRecordsTestCase(unittest.TestCase):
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
            zone = models.HostedZone(
                name="bulk.example.com",
                description="Bulk delete zone",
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
        app.dependency_overrides.clear()
        self.engine.dispose()

    def test_delete_twelve_records_individually(self):
        ids = []
        for index in range(12):
            created = self.client.post(
                f"/hosted-zones/{self.zone_id}/records",
                json={
                    "name": f"host{index}",
                    "record_type": "A",
                    "value": f"203.0.113.{index + 1}",
                    "ttl": 300,
                },
            )
            self.assertEqual(created.status_code, 201, created.text)
            ids.append(created.json()["id"])

        listed = self.client.get(
            f"/hosted-zones/{self.zone_id}/records",
            params={"limit": 10, "skip": 0},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["total"], 12)
        self.assertEqual(len(listed.json()["items"]), 10)

        for record_id in ids:
            deleted = self.client.delete(
                f"/hosted-zones/{self.zone_id}/records/{record_id}"
            )
            self.assertEqual(deleted.status_code, 200, deleted.text)

        empty = self.client.get(f"/hosted-zones/{self.zone_id}/records")
        self.assertEqual(empty.json()["total"], 0)


if __name__ == "__main__":
    unittest.main()
