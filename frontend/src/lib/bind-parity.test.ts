import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBindZoneFile } from "./bind-import";

/** Shared fixtures mirrored by backend test_bind_e2e_regression.py */

const THREE_RECORD_FILE = `
$ORIGIN org.in.
$TTL 300

alias-one IN CNAME @
alias-two IN CNAME www
www IN A 192.0.2.60
`.trim();

describe("BIND FE/BE parity fixtures", () => {
  it("parses the three-record alias sample exactly", () => {
    const result = parseBindZoneFile(THREE_RECORD_FILE, "org.in");
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.issues.length, 0);
    assert.equal(result.records.length, 3);
    const byName = Object.fromEntries(
      result.records.map((record) => [record.name, record])
    );
    assert.equal(byName["alias-one"].value, "org.in");
    assert.equal(byName["alias-two"].value, "www.org.in");
    assert.equal(byName.www.value, "192.0.2.60");
    assert.equal(byName.www.ttl, 300);
  });

  it("blocks mismatched ORIGIN with zero importable records", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN bulk-test.example.com.
alias-one IN CNAME @
www IN A 192.0.2.60
`.trim(),
      "org.in"
    );
    assert.ok(result.conflicts.some((item) => /\$ORIGIN/i.test(item.reason)));
    assert.equal(result.records.length, 0);
  });

  it("expands MX and SRV relative targets", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN org.in.
mail IN MX 10 mailhost
_sip._tcp IN SRV 10 5 5060 sip
`.trim(),
      "org.in"
    );
    assert.equal(result.conflicts.length, 0);
    const byName = Object.fromEntries(
      result.records.map((record) => [record.name, record])
    );
    assert.equal(byName.mail.value, "10 mailhost.org.in");
    assert.equal(byName["_sip._tcp"].value, "10 5 5060 sip.org.in");
  });

  it("blocks invalid IPv4 as a conflict so preview disables import", () => {
    const result = parseBindZoneFile(
      `
$ORIGIN org.in.
good IN A 192.0.2.10
bad IN A 999.0.0.1
`.trim(),
      "org.in"
    );
    assert.ok(result.conflicts.length >= 1);
    assert.equal(result.records.filter((r) => r.name === "bad").length, 0);
  });
});
