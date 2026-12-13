import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findImportConflictsWithExisting,
  parseBindZoneFile,
} from "./bind-import";
import {
  cnameExclusivityConflictReason,
  findCnameExclusivityConflict,
} from "./dns-record-identity";
import { validateDnsRecordForm } from "./dns-validation";

describe("CNAME exclusivity", () => {
  it("rejects A + CNAME in both insertion orders", () => {
    assert.ok(
      cnameExclusivityConflictReason({
        name: "api",
        recordType: "CNAME",
        zoneName: "example.com",
        otherName: "api",
        otherType: "A",
      })
    );
    assert.ok(
      cnameExclusivityConflictReason({
        name: "api",
        recordType: "A",
        zoneName: "example.com",
        otherName: "api",
        otherType: "CNAME",
      })
    );
  });

  it("rejects AAAA and TXT against an existing CNAME", () => {
    const existing = [
      { id: 1, name: "svc", record_type: "CNAME" },
    ];
    assert.ok(
      findCnameExclusivityConflict({
        name: "svc",
        recordType: "AAAA",
        zoneName: "example.com",
        existing,
      })
    );
    assert.ok(
      findCnameExclusivityConflict({
        name: "svc",
        recordType: "TXT",
        zoneName: "example.com",
        existing,
      })
    );
  });

  it("rejects multiple CNAME values at the same owner", () => {
    assert.ok(
      findCnameExclusivityConflict({
        name: "alias",
        recordType: "CNAME",
        zoneName: "example.com",
        existing: [{ id: 2, name: "alias", record_type: "CNAME" }],
      })
    );
  });

  it("allows editing an existing CNAME when excluding itself", () => {
    const conflict = findCnameExclusivityConflict({
      name: "www",
      recordType: "CNAME",
      zoneName: "example.com",
      existing: [{ id: 9, name: "www", record_type: "CNAME" }],
      excludeRecordId: 9,
    });
    assert.equal(conflict, null);
  });

  it("normalizes case and apex names", () => {
    assert.ok(
      cnameExclusivityConflictReason({
        name: "API.Example.COM.",
        recordType: "CNAME",
        zoneName: "example.com",
        otherName: "api",
        otherType: "A",
      })
    );
    assert.ok(
      cnameExclusivityConflictReason({
        name: "@",
        recordType: "CNAME",
        zoneName: "example.com",
        otherName: "example.com.",
        otherType: "TXT",
      })
    );
  });

  it("allows a valid external CNAME target when the owner is free", () => {
    const errors = validateDnsRecordForm({
      name: "cdn",
      recordType: "CNAME",
      value: "target.google.com",
      ttl: 300,
      zoneName: "example.com",
      existingRecords: [{ id: 1, name: "www", record_type: "A" }],
    });
    assert.deepEqual(errors, {});
  });

  it("surfaces CNAME conflicts in the form helper", () => {
    const errors = validateDnsRecordForm({
      name: "api",
      recordType: "CNAME",
      value: "target.google.com",
      ttl: 300,
      zoneName: "example.com",
      existingRecords: [
        { id: 1, name: "api", record_type: "A" },
      ],
    });
    assert.ok(errors.name);
    assert.match(errors.name!, /CNAME/i);
  });

  it("detects in-file and existing BIND CNAME conflicts (atomic preview)", () => {
    const parsed = parseBindZoneFile(
      `
$ORIGIN example.com.
$TTL 300
www IN A 192.0.2.30
www IN CNAME target.google.com.
`.trim(),
      "example.com"
    );
    assert.ok(parsed.conflicts.length >= 1);
    assert.ok(parsed.conflicts.some((c) => /CNAME/i.test(c.reason)));

    const clean = parseBindZoneFile(
      `
$ORIGIN example.com.
$TTL 300
api IN CNAME target.google.com.
`.trim(),
      "example.com"
    );
    assert.equal(clean.conflicts.length, 0);
    const againstExisting = findImportConflictsWithExisting(
      clean.records,
      [
        {
          id: 7,
          name: "api",
          record_type: "A",
          value: "192.0.2.20",
          ttl: 300,
          created_at: null,
          zone_id: 1,
        },
      ],
      "example.com"
    );
    assert.ok(againstExisting.length >= 1);
    assert.ok(againstExisting.some((c) => /CNAME/i.test(c.reason)));
  });
});
