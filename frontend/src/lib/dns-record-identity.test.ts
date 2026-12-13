import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findImportConflictsWithExisting,
  parseBindZoneFile,
} from "./bind-import";
import {
  canonicalDomainRdata,
  canonicalRecordName,
  canonicalRecordValue,
  exactDuplicateKey,
  recordsAreExactDuplicates,
} from "./dns-record-identity";
import type { DnsRecord } from "./api";

describe("dns-record-identity", () => {
  it("treats case and trailing-dot name variants as equal", () => {
    assert.equal(
      canonicalRecordName("WWW.Example.COM.", "example.com"),
      "www.example.com"
    );
    assert.equal(canonicalRecordName("www", "example.com"), "www.example.com");
    assert.equal(canonicalRecordName("@", "example.com"), "example.com");
    assert.equal(
      canonicalRecordName("example.com.", "example.com"),
      "example.com"
    );
  });

  it("detects exact duplicates including case/dot variants", () => {
    assert.equal(
      recordsAreExactDuplicates(
        {
          name: "www",
          recordType: "A",
          value: "203.0.113.10",
          ttl: 300,
        },
        {
          name: "WWW.example.com.",
          recordType: "A",
          value: "203.0.113.10",
          ttl: 300,
        },
        "example.com"
      ),
      true
    );
  });

  it("allows same name/type with different values", () => {
    assert.equal(
      recordsAreExactDuplicates(
        { name: "www", recordType: "A", value: "203.0.113.10", ttl: 300 },
        { name: "www", recordType: "A", value: "203.0.113.11", ttl: 300 },
        "example.com"
      ),
      false
    );
  });

  it("allows multiple MX values", () => {
    const a = exactDuplicateKey({
      name: "@",
      recordType: "MX",
      value: "10 mail1.example.com.",
      ttl: 300,
      zoneName: "example.com",
    });
    const b = exactDuplicateKey({
      name: "example.com",
      recordType: "MX",
      value: "20 mail2.example.com",
      ttl: 300,
      zoneName: "example.com",
    });
    assert.notEqual(a, b);
  });

  it("zone-qualifies CNAME/NS/PTR relative targets for duplicate identity", () => {
    assert.equal(canonicalDomainRdata("www", "org.in"), "www.org.in");
    assert.equal(canonicalDomainRdata("www.org.in.", "org.in"), "www.org.in");
    assert.equal(canonicalDomainRdata("@", "org.in"), "org.in");
    assert.equal(canonicalDomainRdata(".", "org.in"), ".");
    assert.equal(
      exactDuplicateKey({
        name: "alias-two",
        recordType: "CNAME",
        value: "www",
        ttl: 300,
        zoneName: "org.in",
      }),
      exactDuplicateKey({
        name: "alias-two.org.in.",
        recordType: "CNAME",
        value: "www.org.in.",
        ttl: 300,
        zoneName: "org.in",
      })
    );
    assert.equal(
      canonicalRecordValue("NS", "ns1", "example.com"),
      "ns1.example.com"
    );
    assert.equal(
      canonicalRecordValue("PTR", "hjbhn", "org.in"),
      "hjbhn.org.in"
    );
  });

  it("normalizes MX exchange and SRV target only", () => {
    assert.equal(
      canonicalRecordValue("MX", "10 mail", "org.in"),
      "10 mail.org.in"
    );
    assert.equal(
      canonicalRecordValue("MX", "10 mail.org.in.", "org.in"),
      "10 mail.org.in"
    );
    assert.equal(
      canonicalRecordValue("SRV", "10 5 8 7", "org.in"),
      "10 5 8 7.org.in"
    );
    assert.equal(
      canonicalRecordValue("SRV", "10 5 8 7.org.in.", "org.in"),
      "10 5 8 7.org.in"
    );
    assert.equal(
      canonicalRecordValue("SRV", "10 5 5060 .", "org.in"),
      "10 5 5060 ."
    );
  });

  it("does not hostname-expand A/TXT/CAA", () => {
    assert.equal(canonicalRecordValue("A", "192.0.2.1", "org.in"), "192.0.2.1");
    assert.equal(canonicalRecordValue("TXT", "hello", "org.in"), "hello");
    assert.equal(
      canonicalRecordValue("CAA", "0 issue letsencrypt.org", "org.in"),
      "0 issue letsencrypt.org"
    );
  });

  it("keeps TTL in exact duplicate identity", () => {
    assert.notEqual(
      exactDuplicateKey({
        name: "www",
        recordType: "A",
        value: "203.0.113.10",
        ttl: 300,
        zoneName: "example.com",
      }),
      exactDuplicateKey({
        name: "www",
        recordType: "A",
        value: "203.0.113.10",
        ttl: 60,
        zoneName: "example.com",
      })
    );
  });
});

describe("export/import round-trip duplicate preview", () => {
  it("recognizes relative CNAME/PTR/SRV as existing after BIND-style export", () => {
    const zoneName = "org.in";
    const existing: DnsRecord[] = [
      {
        id: 1,
        zone_id: 2,
        name: "alias-two",
        record_type: "CNAME",
        value: "www",
        ttl: 300,
        created_at: null,
      },
      {
        id: 2,
        zone_id: 2,
        name: "do",
        record_type: "PTR",
        value: "hjbhn",
        ttl: 300,
        created_at: null,
      },
      {
        id: 3,
        zone_id: 2,
        name: "today",
        record_type: "SRV",
        value: "10 5 8 7",
        ttl: 300,
        created_at: null,
      },
    ];
    const exported = `
$ORIGIN org.in.
$TTL 300
alias-two.org.in. 300 IN CNAME www
do.org.in. 300 IN PTR hjbhn
today.org.in. 300 IN SRV 10 5 8 7
`.trim();
    const parsed = parseBindZoneFile(exported, zoneName);
    assert.equal(parsed.records.length, 3);
    const conflicts = findImportConflictsWithExisting(
      parsed.records,
      existing,
      zoneName
    );
    assert.equal(conflicts.length, 3);
  });
});

describe("parseBindZoneFile conflicts", () => {
  it("flags exact duplicates inside the file as conflicts", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
www 300 IN A 203.0.113.10
WWW 300 IN A 203.0.113.10
`.trim(),
      "example.com"
    );
    assert.equal(result.conflicts.length, 1);
    assert.equal(result.records.length, 1);
    assert.match(result.conflicts[0].reason, /duplicate/i);
  });

  it("allows same name/type with different values in the file", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
www 300 IN A 203.0.113.10
www 300 IN A 203.0.113.11
`.trim(),
      "example.com"
    );
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.records.length, 2);
  });

  it("detects conflicts against existing zone records", () => {
    const parsed = parseBindZoneFile(
      `
$ORIGIN example.com.
api 300 IN A 203.0.113.10
`.trim(),
      "example.com"
    );
    const existing = [
      {
        id: 7,
        name: "api.example.com",
        record_type: "A",
        value: "203.0.113.10",
        ttl: 300,
        zone_id: 1,
        created_at: null,
      },
    ] as DnsRecord[];
    const conflicts = findImportConflictsWithExisting(
      parsed.records,
      existing,
      "example.com"
    );
    assert.equal(conflicts.length, 1);
    assert.match(conflicts[0].reason, /already exists/i);
  });

  it("treats trailing-dot and case differences as existing conflicts", () => {
    const parsed = parseBindZoneFile(
      `mail.example.com. 300 IN MX 10 mailhost.example.com.`,
      "example.com"
    );
    const existing = [
      {
        id: 3,
        name: "mail",
        record_type: "MX",
        value: "10 mailhost.example.com",
        ttl: 300,
        zone_id: 1,
        created_at: null,
      },
    ] as DnsRecord[];
    const conflicts = findImportConflictsWithExisting(
      parsed.records,
      existing,
      "example.com"
    );
    assert.equal(conflicts.length, 1);
  });

  it("rejects mismatched $ORIGIN against the selected hosted zone", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN bulk-test.example.com.
www 300 IN A 203.0.113.10
`.trim(),
      "in"
    );
    assert.ok(result.conflicts.some((item) => /\$ORIGIN/i.test(item.reason)));
    assert.equal(result.records.length, 0);
  });

  it("rejects absolute owner names outside the selected hosted zone", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
other.example.org. 300 IN A 198.51.100.10
`.trim(),
      "example.com"
    );
    assert.ok(
      result.conflicts.some((item) => /outside hosted zone/i.test(item.reason))
    );
    assert.equal(result.records.length, 0);
  });

  it("keeps matching ORIGIN relative and absolute in-zone names", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN Example.COM.
@ 300 IN A 203.0.113.10
www 300 IN A 203.0.113.11
api.example.com. 300 IN A 203.0.113.12
`.trim(),
      "example.com"
    );
    assert.equal(result.conflicts.length, 0);
    assert.deepEqual(
      result.records.map((record) => record.name).sort(),
      ["@", "api", "www"]
    );
  });

  it("expands CNAME @ / relative / absolute targets under $ORIGIN", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
; comment
www  300  IN  CNAME  @
shop IN CNAME www
cdn IN CNAME cdn.example.com.
`.trim(),
      "example.com"
    );
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.issues.length, 0);
    const byName = Object.fromEntries(
      result.records.map((record) => [record.name, record.value])
    );
    assert.equal(byName.www, "example.com");
    assert.equal(byName.shop, "www.example.com");
    assert.equal(byName.cdn, "cdn.example.com.");
  });

  it("expands CNAME @ under mismatched ORIGIN without hostname errors", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN bulk-test.example.com.
$TTL 300
@ IN A 192.0.2.10
www IN CNAME @
api IN A 192.0.2.20
shop IN CNAME @
`.trim(),
      "org.in"
    );
    assert.ok(result.conflicts.some((item) => /\$ORIGIN/i.test(item.reason)));
    assert.equal(result.records.length, 0);
    assert.equal(
      result.issues.filter((item) => /hostname/i.test(item.message)).length,
      0
    );
  });

  it("keeps multi-value records with comments and default TTL", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
$TTL 120
; multi-value A
www IN A 203.0.113.10
www IN A 203.0.113.11
`.trim(),
      "example.com"
    );
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.records.length, 2);
    assert.ok(result.records.every((record) => record.ttl === 120));
  });

  it("imports the five-record matching BIND sample including CNAME @", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN org.in.
$TTL 300
bind-test-1 IN A 192.0.2.101
bind-test-2 IN A 192.0.2.102
www-bind IN CNAME @
mail-bind IN MX 10 mail.org.in.
txt-bind IN TXT "CloudSphere BIND test"
`.trim(),
      "org.in"
    );
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.issues.length, 0);
    assert.equal(result.records.length, 5);
    const cname = result.records.find((record) => record.name === "www-bind");
    assert.ok(cname);
    assert.equal(cname?.record_type, "CNAME");
    assert.equal(cname?.value, "org.in");
  });

  it("treats invalid supported RDATA as a blocking conflict", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN example.com.
good 300 IN A 203.0.113.10
bad 300 IN CNAME !!!invalid!!!
`.trim(),
      "example.com"
    );
    assert.ok(result.conflicts.length >= 1);
    assert.equal(
      result.records.filter((record) => record.name === "bad").length,
      0
    );
  });
});
