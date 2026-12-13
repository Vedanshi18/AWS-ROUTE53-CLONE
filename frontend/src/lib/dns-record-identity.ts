/**
 * Exact-duplicate identity helpers shared by BIND import and client checks.
 * Mirrors backend dns_validation.exact_duplicate_key semantics.
 */

function normalizeZoneName(zoneName: string): string {
  return zoneName.trim().replace(/\.+$/, "").toLowerCase();
}

function stripTrailingDots(name: string): string {
  return name.replace(/\.+$/, "");
}

export function canonicalRecordName(name: string, zoneName: string): string {
  const zone = normalizeZoneName(zoneName);
  const original = name.trim();
  if (!original || original === "@") {
    return zone;
  }
  const normalized = stripTrailingDots(original).toLowerCase();
  if (normalized === zone || normalized.endsWith(`.${zone}`)) {
    return normalized;
  }
  return `${normalized}.${zone}`;
}

/**
 * Zone-aware hostname normalization for duplicate identity.
 * Relative targets expand under the hosted zone; trailing dots / case ignored.
 * Preserves the DNS root target ".".
 */
export function canonicalDomainRdata(token: string, zoneName: string): string {
  const cleaned = token.trim();
  if (cleaned === ".") {
    return ".";
  }
  return canonicalRecordName(cleaned, zoneName);
}

export function canonicalRecordValue(
  recordType: string,
  value: string,
  zoneName = ""
): string {
  const cleaned = value.trim();
  const rtype = recordType.trim().toUpperCase();

  if (rtype === "A") {
    return cleaned;
  }

  if (rtype === "AAAA") {
    return cleaned.toLowerCase();
  }

  if (rtype === "TXT") {
    return cleaned;
  }

  if (rtype === "MX") {
    const parts = cleaned.split(/\s+/);
    if (parts.length !== 2) {
      return cleaned.toLowerCase();
    }
    const host = zoneName
      ? canonicalDomainRdata(parts[1], zoneName)
      : stripTrailingDots(parts[1]).toLowerCase();
    return `${parts[0]} ${host}`;
  }

  if (rtype === "SRV") {
    const parts = cleaned.split(/\s+/);
    if (parts.length !== 4) {
      return cleaned.toLowerCase();
    }
    const host = zoneName
      ? canonicalDomainRdata(parts[3], zoneName)
      : stripTrailingDots(parts[3]).toLowerCase();
    return `${parts[0]} ${parts[1]} ${parts[2]} ${host}`;
  }

  if (rtype === "CAA") {
    const parts = cleaned.split(/\s+/);
    if (parts.length < 3) {
      return cleaned.toLowerCase();
    }
    const flags = parts[0];
    const tag = parts[1];
    const caValue = parts.slice(2).join(" ");
    return `${flags} ${tag.toLowerCase()} ${caValue}`;
  }

  if (rtype === "CNAME" || rtype === "NS" || rtype === "PTR") {
    if (zoneName) {
      return canonicalDomainRdata(cleaned, zoneName);
    }
    return stripTrailingDots(cleaned).toLowerCase();
  }

  return cleaned.toLowerCase();
}

export type ExactDuplicateKey = string;

export function exactDuplicateKey(input: {
  name: string;
  recordType: string;
  value: string;
  ttl: number;
  zoneName: string;
}): ExactDuplicateKey {
  const name = canonicalRecordName(input.name, input.zoneName);
  const type = input.recordType.trim().toUpperCase();
  const value = canonicalRecordValue(
    input.recordType,
    input.value,
    input.zoneName
  );
  const ttl = Number.isFinite(input.ttl) ? Math.trunc(input.ttl) : 0;
  return `${name}|${type}|${value}|${ttl}`;
}

export function recordsAreExactDuplicates(
  left: {
    name: string;
    recordType: string;
    value: string;
    ttl: number;
  },
  right: {
    name: string;
    recordType: string;
    value: string;
    ttl: number;
  },
  zoneName: string
): boolean {
  return (
    exactDuplicateKey({ ...left, zoneName }) ===
    exactDuplicateKey({ ...right, zoneName })
  );
}

/**
 * RFC-style CNAME exclusivity: a CNAME owner cannot coexist with any other
 * record at the same normalized owner (including another CNAME).
 */
export function cnameExclusivityConflictReason(input: {
  name: string;
  recordType: string;
  zoneName: string;
  otherName: string;
  otherType: string;
}): string | null {
  const owner = canonicalRecordName(input.name, input.zoneName);
  const otherOwner = canonicalRecordName(input.otherName, input.zoneName);
  if (owner !== otherOwner) {
    return null;
  }

  const incoming = input.recordType.trim().toUpperCase();
  const existing = input.otherType.trim().toUpperCase();
  if (incoming === "CNAME") {
    return (
      `CNAME record at '${input.name}' conflicts with existing ` +
      `${existing} record at the same owner name. A CNAME owner ` +
      "cannot coexist with other record types (or another CNAME)."
    );
  }
  if (existing === "CNAME") {
    return (
      `${incoming} record at '${input.name}' conflicts with an existing ` +
      "CNAME at the same owner name. A CNAME owner cannot coexist " +
      "with other record types."
    );
  }
  return null;
}

export function findCnameExclusivityConflict(input: {
  name: string;
  recordType: string;
  zoneName: string;
  existing: Array<{
    id?: number;
    name: string;
    record_type: string;
  }>;
  excludeRecordId?: number | null;
}): string | null {
  for (const row of input.existing) {
    if (
      input.excludeRecordId != null &&
      row.id != null &&
      row.id === input.excludeRecordId
    ) {
      continue;
    }
    const reason = cnameExclusivityConflictReason({
      name: input.name,
      recordType: input.recordType,
      zoneName: input.zoneName,
      otherName: row.name,
      otherType: row.record_type,
    });
    if (reason) {
      return reason;
    }
  }
  return null;
}
