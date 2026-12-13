import type { DnsRecordType } from "@/lib/api";
import { findCnameExclusivityConflict } from "@/lib/dns-record-identity";

const LABEL_RE =
  /^(?:[A-Za-z0-9_]|[A-Za-z0-9_][A-Za-z0-9_-]{0,61}[A-Za-z0-9_])$/;
const CAA_TAG_RE = /^[A-Za-z0-9]+$/;

export type DnsFieldErrors = {
  name?: string;
  value?: string;
  ttl?: string;
};

function normalizeZoneName(zoneName: string): string {
  return zoneName.trim().replace(/\.+$/, "").toLowerCase();
}

function stripTrailingDots(name: string): string {
  return name.replace(/\.+$/, "");
}

function labelValid(label: string): boolean {
  if (label === "*") {
    return true;
  }
  if (!label || label.length > 63) {
    return false;
  }
  return LABEL_RE.test(label);
}

function labelsValid(labels: string[]): boolean {
  return labels.length > 0 && labels.every(labelValid);
}

export function isValidHostname(
  hostname: string,
  options: { allowTrailingDot?: boolean; allowRootDot?: boolean } = {}
): boolean {
  const allowTrailingDot = options.allowTrailingDot ?? true;
  const allowRootDot = options.allowRootDot ?? false;
  let raw = hostname.trim();
  if (allowRootDot && raw === ".") {
    return true;
  }
  if (!raw || /\s/.test(raw) || raw === ".") {
    return false;
  }
  if (allowTrailingDot) {
    raw = stripTrailingDots(raw);
  } else if (raw.endsWith(".")) {
    return false;
  }
  if (!raw || raw.length > 253) {
    return false;
  }
  if (isValidIpv4(raw) || isValidIpv6(raw)) {
    return false;
  }
  return labelsValid(raw.split("."));
}

export function isValidIpv4(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) {
    return false;
  }
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) {
      return false;
    }
    if (part.length > 1 && part.startsWith("0")) {
      return false;
    }
    const number = Number(part);
    return number >= 0 && number <= 255 && String(number) === part;
  });
}

/**
 * Strict IPv6 check aligned with backend `ipaddress.IPv6Address`:
 * - rejects zone/interface suffixes (`%eth0`)
 * - accepts standard compressed/expanded forms and IPv4-mapped IPv6
 */
export function isValidIpv6(value: string): boolean {
  const raw = value.trim();
  if (!raw || /\s/.test(raw) || raw.includes("%")) {
    return false;
  }

  // Split optional IPv4 tail (e.g. ::ffff:192.0.2.1).
  let hextetPart = raw;
  let ipv4Tail: string | null = null;
  const lastColon = raw.lastIndexOf(":");
  if (lastColon >= 0 && raw.includes(".")) {
    ipv4Tail = raw.slice(lastColon + 1);
    if (!isValidIpv4(ipv4Tail)) {
      return false;
    }
    hextetPart = raw.slice(0, lastColon);
  }

  if (hextetPart.includes(":::")) {
    return false;
  }

  const doubleColonCount = (hextetPart.match(/::/g) || []).length;
  if (doubleColonCount > 1) {
    return false;
  }

  const hasCompression = doubleColonCount === 1;
  const sides = hasCompression ? hextetPart.split("::") : [hextetPart];
  if (sides.length > 2) {
    return false;
  }

  const hextets: string[] = [];
  for (const side of sides) {
    if (side === "") {
      continue;
    }
    const parts = side.split(":");
    for (const part of parts) {
      if (!/^[0-9a-fA-F]{1,4}$/.test(part)) {
        return false;
      }
      hextets.push(part);
    }
  }

  const maxHextets = ipv4Tail ? 6 : 8;
  if (hasCompression) {
    if (hextets.length >= maxHextets) {
      return false;
    }
  } else if (hextets.length !== maxHextets) {
    return false;
  }

  return true;
}

export function validateRecordName(
  name: string,
  zoneName: string
): string | null {
  const original = name.trim();
  if (!original) {
    return "Record name must not be blank.";
  }

  const zone = normalizeZoneName(zoneName);
  if (!zone) {
    return "Hosted zone name is invalid.";
  }

  if (original === "@") {
    return null;
  }

  const absolute = original.endsWith(".") && original !== ".";
  const normalized = stripTrailingDots(original).toLowerCase();
  if (!normalized) {
    return "Record name must not be blank.";
  }
  if (normalized.length > 253) {
    return "Record name must be 253 characters or fewer.";
  }

  const labels = normalized.split(".");
  if (!labelsValid(labels)) {
    return "Record name contains invalid DNS labels.";
  }

  const inZone = normalized === zone || normalized.endsWith(`.${zone}`);
  if (inZone) {
    return null;
  }

  if (absolute) {
    return `Record name must belong to hosted zone '${zone}'.`;
  }

  // Relative single- or multi-label name (www, api.v1, _sip._tcp, *).
  return null;
}

function validateTxt(value: string): string | null {
  if ((value.match(/"/g) || []).length % 2 !== 0) {
    return "TXT value has unmatched quote characters.";
  }
  if (value.length > 4096) {
    return "TXT value must be 4096 characters or fewer.";
  }
  return null;
}

function validateMx(value: string): string | null {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 2) {
    return "MX value must be '<priority> <mail-server>', e.g. '10 mail.example.com' or '0 .'.";
  }
  const [priorityRaw, host] = parts;
  if (!/^\d+$/.test(priorityRaw)) {
    return "MX priority must be an integer between 0 and 65535.";
  }
  const priority = Number(priorityRaw);
  if (priority < 0 || priority > 65535) {
    return "MX priority must be an integer between 0 and 65535.";
  }
  if (host === ".") {
    return null;
  }
  if (!isValidHostname(host)) {
    return "MX mail-server must be a valid hostname or '.'.";
  }
  return null;
}

function validateSrv(value: string): string | null {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 4) {
    return "SRV value must be '<priority> <weight> <port> <target>', e.g. '10 5 5060 sip.example.com'.";
  }
  const [priorityRaw, weightRaw, portRaw, target] = parts;
  for (const [label, raw] of [
    ["priority", priorityRaw],
    ["weight", weightRaw],
    ["port", portRaw],
  ] as const) {
    if (!/^\d+$/.test(raw)) {
      return "SRV priority, weight, and port must be integers.";
    }
    const number = Number(raw);
    if (number < 0 || number > 65535) {
      return `SRV ${label} must be between 0 and 65535.`;
    }
  }
  if (target !== "." && !isValidHostname(target)) {
    return "SRV target must be a valid hostname or '.'.";
  }
  return null;
}

function validateCaa(value: string): string | null {
  const match = value
    .trim()
    .match(/^(\d+)\s+(\S+)\s+("(?:\\.|[^"\\])*"|[^\s"].*)$/);
  if (!match) {
    return "CAA value must be '<flags> <tag> <ca-domain>', e.g. '0 issue example.com'.";
  }
  const flags = Number(match[1]);
  const tag = match[2];
  if (!Number.isInteger(flags) || flags < 0 || flags > 255) {
    return "CAA flags must be an integer between 0 and 255.";
  }
  if (!CAA_TAG_RE.test(tag)) {
    return "CAA tag must be alphanumeric (e.g. issue, issuewild, iodef).";
  }
  return null;
}

export function validateRecordValue(
  recordType: DnsRecordType,
  value: string
): string | null {
  const cleaned = value.trim();
  if (!cleaned) {
    return "Value must not be blank.";
  }

  switch (recordType) {
    case "A":
      if (!isValidIpv4(cleaned)) {
        if (/^\d+\.\d+\.\d+\.\d+$/.test(cleaned) && cleaned.split(".").some((p) => p.length > 1 && p.startsWith("0"))) {
          return "A record value must be a valid IPv4 address (leading zeros are not allowed).";
        }
        return "A record value must be a valid IPv4 address.";
      }
      return null;
    case "AAAA":
      if (cleaned.includes("%")) {
        return "AAAA record value must not include a zone/interface suffix (e.g. %eth0).";
      }
      return isValidIpv6(cleaned)
        ? null
        : "AAAA record value must be a valid IPv6 address.";
    case "CNAME":
    case "NS":
    case "PTR":
      return isValidHostname(cleaned)
        ? null
        : "Value must be a valid hostname / domain name.";
    case "TXT":
      return validateTxt(cleaned);
    case "MX":
      return validateMx(cleaned);
    case "SRV":
      return validateSrv(cleaned);
    case "CAA":
      return validateCaa(cleaned);
    default:
      return "Unsupported record type.";
  }
}

export function validateDnsRecordForm(input: {
  name: string;
  recordType: DnsRecordType;
  value: string;
  ttl: number;
  zoneName: string;
  existingRecords?: Array<{
    id?: number;
    name: string;
    record_type: string;
  }>;
  excludeRecordId?: number | null;
}): DnsFieldErrors {
  const errors: DnsFieldErrors = {};
  const nameError = validateRecordName(input.name, input.zoneName);
  if (nameError) {
    errors.name = nameError;
  }
  const valueError = validateRecordValue(input.recordType, input.value);
  if (valueError) {
    errors.value = valueError;
  }
  if (!Number.isFinite(input.ttl) || input.ttl < 0) {
    errors.ttl = "TTL must be 0 or greater.";
  }
  if (!errors.name && input.existingRecords) {
    const cnameConflict = findCnameExclusivityConflict({
      name: input.name,
      recordType: input.recordType,
      zoneName: input.zoneName,
      existing: input.existingRecords,
      excludeRecordId: input.excludeRecordId,
    });
    if (cnameConflict) {
      errors.name = cnameConflict;
    }
  }
  return errors;
}
