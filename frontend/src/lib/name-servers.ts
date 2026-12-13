import type { DnsRecord, HostedZone } from "@/lib/api";

/**
 * Deterministic mock hostnames for UI layout when a zone has no NS records.
 * These are NOT AWS-assigned name servers and do not resolve real DNS.
 */
export function placeholderNameServers(zone: HostedZone): string[] {
  const id = Math.abs(zone.id) || 1;
  const a = (id % 900) + 100;
  const b = ((id * 7) % 90) + 10;
  const c = ((id * 13) % 900) + 100;
  const d = ((id * 17) % 90) + 10;
  const e = ((id * 19) % 900) + 100;
  const f = ((id * 23) % 90) + 10;
  const g = ((id * 29) % 900) + 100;
  const h = ((id * 31) % 90) + 10;
  return [
    `ns-${a}.example-mock-${b}.local`,
    `ns-${c}.example-mock-${d}.local`,
    `ns-${e}.example-mock-${f}.local`,
    `ns-${g}.example-mock-${h}.local`,
  ];
}

/** Prefer NS record values from the API; fall back to clearly labeled mocks. */
export function resolveNameServers(
  zone: HostedZone,
  records: DnsRecord[]
): { servers: string[]; source: "records" | "placeholder" } {
  const fromRecords = records
    .filter((record) => String(record.record_type).toUpperCase() === "NS")
    .map((record) => record.value.trim())
    .filter(Boolean);

  const unique = Array.from(new Set(fromRecords));
  if (unique.length > 0) {
    return { servers: unique, source: "records" };
  }
  return { servers: placeholderNameServers(zone), source: "placeholder" };
}
