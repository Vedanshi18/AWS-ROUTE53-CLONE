import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCreatedAt } from "./format-created-at";

describe("formatCreatedAt (Asia/Kolkata)", () => {
  it("treats timezone-naive UTC as UTC and converts to IST (+5:30)", () => {
    // 12:00 UTC → 17:30 IST on the same calendar day
    const out = formatCreatedAt("2024-12-13T12:00:00");
    assert.match(out, /13\/12\/2024/);
    assert.match(out, /5:30:00\s*pm/i);
  });

  it("rolls the calendar day when UTC evening crosses midnight in IST", () => {
    // 20:00 UTC → 01:30 IST next day
    const out = formatCreatedAt("2024-12-13T20:00:00");
    assert.match(out, /14\/12\/2024/);
    assert.match(out, /1:30:00\s*am/i);
  });

  it("does not double-convert values that already end with Z", () => {
    const naive = formatCreatedAt("2024-12-13T12:00:00");
    const withZ = formatCreatedAt("2024-12-13T12:00:00Z");
    assert.equal(withZ, naive);
  });

  it("does not double-convert explicit UTC and IST offsets for the same instant", () => {
    const utcOffset = formatCreatedAt("2024-12-13T12:00:00+00:00");
    const istOffset = formatCreatedAt("2024-12-13T17:30:00+05:30");
    const naive = formatCreatedAt("2024-12-13T12:00:00");
    assert.equal(utcOffset, naive);
    assert.equal(istOffset, naive);
  });

  it("returns em dash for null/empty and the raw string for invalid inputs", () => {
    assert.equal(formatCreatedAt(null), "—");
    assert.equal(formatCreatedAt(""), "—");
    assert.equal(formatCreatedAt("not-a-date"), "not-a-date");
    assert.equal(formatCreatedAt("2024-99-99T99:99:99"), "2024-99-99T99:99:99");
  });
});
