import {
  DNS_RECORD_TYPES,
  type DnsRecord,
  type DnsRecordType,
} from "@/lib/api";
import { validateDnsRecordForm } from "@/lib/dns-validation";
import {
  cnameExclusivityConflictReason,
  exactDuplicateKey,
} from "@/lib/dns-record-identity";

export type ParsedBindRecord = {
  name: string;
  record_type: DnsRecordType;
  value: string;
  ttl: number;
  line: number;
};

export type BindImportIssue = {
  line: number;
  message: string;
  raw?: string;
};

export type BindImportConflict = {
  line: number;
  name: string;
  record_type: string;
  reason: string;
  raw?: string;
};

export type BindImportResult = {
  records: ParsedBindRecord[];
  issues: BindImportIssue[];
  conflicts: BindImportConflict[];
  origin: string | null;
  defaultTtl: number;
};

const SUPPORTED = new Set<string>(DNS_RECORD_TYPES);

function stripInlineComment(line: string): string {
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ";" && !inQuotes) {
      return line.slice(0, i).trim();
    }
  }
  return line.trim();
}

function unquoteTxt(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
  return trimmed;
}

function normalizeZoneName(zoneName: string): string {
  return zoneName.trim().replace(/\.+$/, "").toLowerCase();
}

function expandOwnerToFqdn(owner: string, origin: string): string {
  const cleaned = owner.trim();
  const apex = normalizeZoneName(origin);
  if (!cleaned || cleaned === "@") {
    return apex;
  }
  if (cleaned.endsWith(".")) {
    return normalizeZoneName(cleaned);
  }
  return `${cleaned.replace(/\.+$/, "").toLowerCase()}.${apex}`;
}

function expandDomainRdataToken(token: string, origin: string): string {
  const cleaned = token.trim();
  const apex = normalizeZoneName(origin);
  if (cleaned === "@") {
    return apex;
  }
  if (cleaned === ".") {
    return ".";
  }
  if (cleaned.endsWith(".")) {
    return cleaned;
  }
  return `${cleaned.replace(/\.+$/, "").toLowerCase()}.${apex}`;
}

function expandRdataForOrigin(
  recordType: string,
  value: string,
  origin: string
): string {
  if (recordType === "CNAME" || recordType === "NS" || recordType === "PTR") {
    return expandDomainRdataToken(value, origin);
  }
  if (recordType === "MX") {
    const parts = value.split(/\s+/);
    if (parts.length === 2) {
      return `${parts[0]} ${expandDomainRdataToken(parts[1], origin)}`;
    }
    return value;
  }
  if (recordType === "SRV") {
    const parts = value.split(/\s+/);
    if (parts.length === 4) {
      const [priority, weight, port, target] = parts;
      return `${priority} ${weight} ${port} ${expandDomainRdataToken(target, origin)}`;
    }
    return value;
  }
  return value;
}

function fqdnBelongsToZone(fqdn: string, zoneName: string): boolean {
  const name = normalizeZoneName(fqdn);
  const zone = normalizeZoneName(zoneName);
  return name === zone || name.endsWith(`.${zone}`);
}

function zoneRelativeName(fqdn: string, zoneName: string): string {
  const name = normalizeZoneName(fqdn);
  const zone = normalizeZoneName(zoneName);
  if (name === zone) {
    return "@";
  }
  const suffix = `.${zone}`;
  if (name.endsWith(suffix)) {
    return name.slice(0, -suffix.length);
  }
  throw new Error(`Record name must belong to hosted zone '${zone}'.`);
}

/**
 * Best-effort BIND zone file parser for common single-line resource records.
 * Supports A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA used by this clone.
 *
 * Exact duplicates inside the file become blocking conflicts (AWS-like:
 * import fails and creates nothing). Unsupported lines are non-blocking
 * issues that are skipped.
 */
export function parseBindZoneFile(
  contents: string,
  zoneName: string
): BindImportResult {
  const lines = contents.split(/\r?\n/);
  const zone = normalizeZoneName(zoneName);
  let origin: string | null = zone;
  let fileOrigin = zone;
  let defaultTtl = 300;
  const records: ParsedBindRecord[] = [];
  const issues: BindImportIssue[] = [];
  const conflicts: BindImportConflict[] = [];

  const seenKeys = new Map<string, number>();

  if (contents.trim().length === 0) {
    issues.push({
      line: 0,
      message: "The file is empty. Add BIND resource records and try again.",
    });
    return { records, issues, conflicts, origin, defaultTtl };
  }

  lines.forEach((rawLine, index) => {
    const lineNo = index + 1;
    const line = stripInlineComment(rawLine);
    if (!line) {
      return;
    }

    if (line.startsWith("$ORIGIN")) {
      const value = line.slice("$ORIGIN".length).trim().replace(/\.$/, "");
      if (value) {
        fileOrigin = normalizeZoneName(value);
        origin = fileOrigin;
        if (fileOrigin !== zone) {
          conflicts.push({
            line: lineNo,
            name: value,
            record_type: "",
            reason: `$ORIGIN '${value}' does not match hosted zone '${zoneName}'. Import creates no records.`,
            raw: rawLine,
          });
        }
      }
      return;
    }

    if (line.startsWith("$TTL")) {
      const value = Number(line.slice("$TTL".length).trim());
      if (Number.isFinite(value) && value >= 0) {
        defaultTtl = Math.floor(value);
      }
      return;
    }

    if (line.startsWith("$")) {
      const directive = line.split(/\s+/)[0]?.toUpperCase() ?? "$";
      if (directive === "$GENERATE" || directive === "$INCLUDE") {
        conflicts.push({
          line: lineNo,
          name: "",
          record_type: "",
          reason: `Unsupported directive ${directive} (AWS import fails on this).`,
          raw: rawLine,
        });
        return;
      }
      issues.push({
        line: lineNo,
        message: `Unsupported directive skipped: ${directive}`,
        raw: rawLine,
      });
      return;
    }

    // owner [ttl] [class] type rdata...
    const tokens = line.match(/(?:[^\s"]+|"[^"]*")+/g);
    if (!tokens || tokens.length < 2) {
      issues.push({
        line: lineNo,
        message: "Could not parse resource record.",
        raw: rawLine,
      });
      return;
    }

    let cursor = 0;
    const owner = tokens[cursor++];
    let ttl = defaultTtl;

    if (cursor < tokens.length && /^\d+$/.test(tokens[cursor])) {
      ttl = Number(tokens[cursor++]);
    }

    if (cursor < tokens.length && /^(IN|CH|HS)$/i.test(tokens[cursor])) {
      cursor += 1;
    }

    if (cursor >= tokens.length) {
      issues.push({
        line: lineNo,
        message: "Missing record type.",
        raw: rawLine,
      });
      return;
    }

    const typeToken = tokens[cursor++].toUpperCase();
    if (typeToken === "SOA") {
      issues.push({
        line: lineNo,
        message: "SOA record ignored (AWS also ignores SOA on import).",
        raw: rawLine,
      });
      return;
    }
    if (!SUPPORTED.has(typeToken)) {
      issues.push({
        line: lineNo,
        message: `Unsupported record type ${typeToken}.`,
        raw: rawLine,
      });
      return;
    }

    const rdataTokens = tokens.slice(cursor);
    if (rdataTokens.length === 0) {
      issues.push({
        line: lineNo,
        message: "Missing record value.",
        raw: rawLine,
      });
      return;
    }

    let value = rdataTokens.join(" ");
    if (typeToken === "TXT") {
      value = unquoteTxt(value);
    } else {
      value = expandRdataForOrigin(typeToken, value, fileOrigin);
    }

    const fqdn = expandOwnerToFqdn(owner, fileOrigin);
    if (!fqdnBelongsToZone(fqdn, zone)) {
      conflicts.push({
        line: lineNo,
        name: owner,
        record_type: typeToken,
        reason: `Record name '${owner}' resolves to '${fqdn}', which is outside hosted zone '${zoneName}'.`,
        raw: rawLine,
      });
      return;
    }

    let name: string;
    try {
      name = zoneRelativeName(fqdn, zone);
    } catch (error) {
      conflicts.push({
        line: lineNo,
        name: owner,
        record_type: typeToken,
        reason:
          error instanceof Error
            ? error.message
            : "Record name is outside this hosted zone.",
        raw: rawLine,
      });
      return;
    }

    const recordType = typeToken as DnsRecordType;
    const fieldErrors = validateDnsRecordForm({
      name,
      recordType,
      value,
      ttl,
      zoneName,
    });

    if (Object.keys(fieldErrors).length > 0) {
      // Match backend: invalid supported RRs are blocking conflicts, not soft skips.
      conflicts.push({
        line: lineNo,
        name: owner,
        record_type: recordType,
        reason: Object.values(fieldErrors).join(" "),
        raw: rawLine,
      });
      return;
    }

    const dedupeKey = exactDuplicateKey({
      name,
      recordType,
      value,
      ttl,
      zoneName,
    });
    const firstLine = seenKeys.get(dedupeKey);
    if (firstLine !== undefined) {
      conflicts.push({
        line: lineNo,
        name,
        record_type: recordType,
        reason: `Exact duplicate of line ${firstLine} in this zone file.`,
        raw: rawLine,
      });
      return;
    }

    let cnameReason: string | null = null;
    for (const prior of records) {
      const reason = cnameExclusivityConflictReason({
        name,
        recordType,
        zoneName,
        otherName: prior.name,
        otherType: prior.record_type,
      });
      if (reason) {
        cnameReason = `${reason} (conflicts with line ${prior.line} in this zone file).`;
        break;
      }
    }
    if (cnameReason) {
      conflicts.push({
        line: lineNo,
        name,
        record_type: recordType,
        reason: cnameReason,
        raw: rawLine,
      });
      return;
    }

    seenKeys.set(dedupeKey, lineNo);

    records.push({
      name,
      record_type: recordType,
      value,
      ttl,
      line: lineNo,
    });
  });

  // Foreign $ORIGIN must not leave relative names attributed to this zone.
  if (conflicts.some((conflict) => conflict.reason.startsWith("$ORIGIN"))) {
    records.length = 0;
  }

  if (records.length === 0 && issues.length === 0 && conflicts.length === 0) {
    issues.push({
      line: 0,
      message:
        "No supported resource records found. Expected lines like: name TTL IN A 192.0.2.1",
    });
  }

  return { records, issues, conflicts, origin, defaultTtl };
}

/**
 * Compare parsed BIND records against existing hosted-zone records.
 * Returns blocking conflicts for exact duplicates (AWS: import creates nothing).
 */
export function findImportConflictsWithExisting(
  parsed: ParsedBindRecord[],
  existing: DnsRecord[],
  zoneName: string
): BindImportConflict[] {
  const existingByKey = new Map<string, DnsRecord>();
  for (const record of existing) {
    const key = exactDuplicateKey({
      name: record.name,
      recordType: String(record.record_type),
      value: record.value,
      ttl: record.ttl,
      zoneName,
    });
    if (!existingByKey.has(key)) {
      existingByKey.set(key, record);
    }
  }

  const conflicts: BindImportConflict[] = [];
  for (const record of parsed) {
    const key = exactDuplicateKey({
      name: record.name,
      recordType: record.record_type,
      value: record.value,
      ttl: record.ttl,
      zoneName,
    });
    const match = existingByKey.get(key);
    if (match) {
      conflicts.push({
        line: record.line,
        name: record.name,
        record_type: record.record_type,
        reason: `Already exists in hosted zone as ${match.name} ${match.record_type} (id ${match.id}).`,
      });
      continue;
    }

    for (const row of existing) {
      const reason = cnameExclusivityConflictReason({
        name: record.name,
        recordType: record.record_type,
        zoneName,
        otherName: row.name,
        otherType: String(row.record_type),
      });
      if (reason) {
        conflicts.push({
          line: record.line,
          name: record.name,
          record_type: record.record_type,
          reason: `${reason} (existing ${row.name} ${row.record_type} id ${row.id}).`,
        });
        break;
      }
    }
  }
  return conflicts;
}
