"""
BIND zone-file parsing and atomic import helpers for CloudSphere.

Mirrors the frontend bind-import semantics for preview consistency, while the
API remains the authoritative import path (single transaction).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

import models
from dns_validation import (
    DNSValidationError,
    cname_exclusivity_conflict_reason,
    exact_duplicate_key,
    normalize_zone_name,
    validate_dns_record_payload,
)

SUPPORTED_TYPES = frozenset(
    {"A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA"}
)

# AWS documents a 1000-record import ceiling.
MAX_IMPORT_RECORDS = 1000

# Tokenize BIND RR lines while keeping quoted TXT segments intact.
_TOKEN_RE = re.compile(r'(?:[^\s"]+|"[^"]*")+', re.UNICODE)

# Optional hook for tests: called as hook(index, record) after each pending add.
# Raise to abort before commit; the import endpoint rolls the session back.
_import_insert_hook = None


def set_import_insert_hook(hook) -> None:
    """Test-only: set/clear a callback invoked after each staged insert."""
    global _import_insert_hook
    _import_insert_hook = hook


@dataclass
class BindIssue:
    line: int
    message: str
    raw: str | None = None


@dataclass
class BindConflict:
    line: int
    name: str
    record_type: str
    reason: str
    raw: str | None = None


@dataclass
class ParsedBindRecord:
    name: str
    record_type: str
    value: str
    ttl: int
    line: int


@dataclass
class BindParseResult:
    records: list[ParsedBindRecord] = field(default_factory=list)
    issues: list[BindIssue] = field(default_factory=list)
    conflicts: list[BindConflict] = field(default_factory=list)
    origin: str | None = None
    default_ttl: int = 300


def _strip_inline_comment(line: str) -> str:
    in_quotes = False
    for index, ch in enumerate(line):
        if ch == '"':
            in_quotes = not in_quotes
            continue
        if ch == ";" and not in_quotes:
            return line[:index].strip()
    return line.strip()


def _unquote_txt(value: str) -> str:
    trimmed = value.strip()
    if len(trimmed) >= 2 and trimmed.startswith('"') and trimmed.endswith('"'):
        return (
            trimmed[1:-1]
            .replace('\\"', '"')
            .replace("\\\\", "\\")
        )
    return trimmed


def _expand_owner_to_fqdn(owner: str, origin: str) -> str:
    """
    Expand a BIND owner name under $ORIGIN to an absolute name (no trailing dot).

    Relative names and @ are concatenated with origin. Absolute names (trailing
    dot) keep their FQDN as written.
    """
    cleaned = owner.strip()
    apex = normalize_zone_name(origin)
    if not cleaned or cleaned == "@":
        return apex
    if cleaned.endswith("."):
        return normalize_zone_name(cleaned)
    return f"{cleaned.rstrip('.').lower()}.{apex}"


def _expand_domain_rdata_token(token: str, origin: str) -> str:
    """
    Expand a BIND domain token used in RDATA (@, relative, or absolute).

    Absolute names (trailing dot) are preserved. @ and relative names use the
    active $ORIGIN — including when that ORIGIN later fails zone-ownership checks.
    """
    cleaned = token.strip()
    apex = normalize_zone_name(origin)
    if cleaned == "@":
        return apex
    if cleaned == ".":
        return "."
    if cleaned.endswith("."):
        return cleaned
    return f"{cleaned.rstrip('.').lower()}.{apex}"


def _expand_rdata_for_origin(record_type: str, value: str, origin: str) -> str:
    """Apply BIND $ORIGIN rules to hostname-like RDATA fields."""
    if record_type in {"CNAME", "NS", "PTR"}:
        return _expand_domain_rdata_token(value, origin)
    if record_type == "MX":
        parts = value.split()
        if len(parts) == 2:
            return f"{parts[0]} {_expand_domain_rdata_token(parts[1], origin)}"
        return value
    if record_type == "SRV":
        parts = value.split()
        if len(parts) == 4:
            priority, weight, port, target = parts
            return (
                f"{priority} {weight} {port} "
                f"{_expand_domain_rdata_token(target, origin)}"
            )
        return value
    return value


def _fqdn_belongs_to_zone(fqdn: str, zone_name: str) -> bool:
    name = normalize_zone_name(fqdn)
    zone = normalize_zone_name(zone_name)
    return name == zone or name.endswith("." + zone)


def _zone_relative_name(fqdn: str, zone_name: str) -> str:
    """Convert an in-zone FQDN to the relative owner name stored by CloudSphere."""
    name = normalize_zone_name(fqdn)
    zone = normalize_zone_name(zone_name)
    if name == zone:
        return "@"
    suffix = "." + zone
    if name.endswith(suffix):
        return name[: -len(suffix)]
    raise DNSValidationError(
        f"Record name must belong to hosted zone '{zone}'.",
        field="name",
    )


def parse_bind_zone_file(contents: str, zone_name: str) -> BindParseResult:
    """Parse BIND text into validated records, soft issues, and hard conflicts."""
    zone = normalize_zone_name(zone_name)
    result = BindParseResult(origin=zone, default_ttl=300)
    # Always track the file's active $ORIGIN for BIND expansion, even when it
    # fails hosted-zone ownership (so @ / relative RDATA still parse correctly).
    file_origin = zone
    seen_keys: dict[tuple, int] = {}

    if not contents.strip():
        result.issues.append(
            BindIssue(
                line=0,
                message="The file is empty. Add BIND resource records and try again.",
            )
        )
        return result

    for index, raw_line in enumerate(contents.splitlines()):
        line_no = index + 1
        line = _strip_inline_comment(raw_line)
        if not line:
            continue

        if line.startswith("$ORIGIN"):
            value = line[len("$ORIGIN") :].strip().rstrip(".")
            if value:
                file_origin = normalize_zone_name(value)
                result.origin = file_origin
                # AWS: domain names in the zone file must match the hosted zone.
                if file_origin != zone:
                    result.conflicts.append(
                        BindConflict(
                            line=line_no,
                            name=value,
                            record_type="",
                            reason=(
                                f"$ORIGIN '{value}' does not match hosted zone "
                                f"'{zone_name}'. Import creates no records."
                            ),
                            raw=raw_line,
                        )
                    )
            continue

        if line.startswith("$TTL"):
            ttl_token = line[len("$TTL") :].strip()
            try:
                ttl_value = int(ttl_token)
            except ValueError:
                ttl_value = -1
            if ttl_value >= 0:
                result.default_ttl = ttl_value
            continue

        if line.startswith("$"):
            directive = line.split()[0].upper()
            if directive in {"$GENERATE", "$INCLUDE"}:
                result.conflicts.append(
                    BindConflict(
                        line=line_no,
                        name="",
                        record_type="",
                        reason=(
                            f"Unsupported directive {directive} "
                            "(AWS import fails on this)."
                        ),
                        raw=raw_line,
                    )
                )
            else:
                result.issues.append(
                    BindIssue(
                        line=line_no,
                        message=f"Unsupported directive skipped: {directive}",
                        raw=raw_line,
                    )
                )
            continue

        tokens = _TOKEN_RE.findall(line)
        if len(tokens) < 2:
            result.issues.append(
                BindIssue(
                    line=line_no,
                    message="Could not parse resource record.",
                    raw=raw_line,
                )
            )
            continue

        cursor = 0
        owner = tokens[cursor]
        cursor += 1
        ttl = result.default_ttl

        if cursor < len(tokens) and tokens[cursor].isdigit():
            ttl = int(tokens[cursor])
            cursor += 1

        if cursor < len(tokens) and tokens[cursor].upper() in {"IN", "CH", "HS"}:
            cursor += 1

        if cursor >= len(tokens):
            result.issues.append(
                BindIssue(
                    line=line_no,
                    message="Missing record type.",
                    raw=raw_line,
                )
            )
            continue

        type_token = tokens[cursor].upper()
        cursor += 1

        if type_token == "SOA":
            result.issues.append(
                BindIssue(
                    line=line_no,
                    message="SOA record ignored (AWS also ignores SOA on import).",
                    raw=raw_line,
                )
            )
            continue

        if type_token not in SUPPORTED_TYPES:
            result.issues.append(
                BindIssue(
                    line=line_no,
                    message=f"Unsupported record type {type_token}.",
                    raw=raw_line,
                )
            )
            continue

        rdata_tokens = tokens[cursor:]
        if not rdata_tokens:
            result.issues.append(
                BindIssue(
                    line=line_no,
                    message="Missing record value.",
                    raw=raw_line,
                )
            )
            continue

        value = " ".join(rdata_tokens)
        if type_token == "TXT":
            value = _unquote_txt(value)
        else:
            value = _expand_rdata_for_origin(type_token, value, file_origin)

        # Expand owners under the file $ORIGIN, then require the FQDN to belong
        # to the selected hosted zone (AWS: record domain names must match).
        fqdn = _expand_owner_to_fqdn(owner, file_origin)
        if not _fqdn_belongs_to_zone(fqdn, zone):
            result.conflicts.append(
                BindConflict(
                    line=line_no,
                    name=owner,
                    record_type=type_token,
                    reason=(
                        f"Record name '{owner}' resolves to '{fqdn}', which is "
                        f"outside hosted zone '{zone_name}'."
                    ),
                    raw=raw_line,
                )
            )
            continue

        try:
            name = _zone_relative_name(fqdn, zone)
            cleaned_name, cleaned_value = validate_dns_record_payload(
                name=name,
                record_type=type_token,
                value=value,
                zone_name=zone_name,
            )
        except DNSValidationError as error:
            # Supported RRs that fail validation must fail-closed (not soft-skip),
            # otherwise imports can succeed with a silent subset of the file.
            result.conflicts.append(
                BindConflict(
                    line=line_no,
                    name=owner,
                    record_type=type_token,
                    reason=error.message,
                    raw=raw_line,
                )
            )
            continue

        if ttl < 0:
            result.conflicts.append(
                BindConflict(
                    line=line_no,
                    name=owner,
                    record_type=type_token,
                    reason="TTL must be 0 or greater.",
                    raw=raw_line,
                )
            )
            continue

        key = exact_duplicate_key(
            name=cleaned_name,
            record_type=type_token,
            value=cleaned_value,
            ttl=ttl,
            zone_name=zone_name,
        )
        first_line = seen_keys.get(key)
        if first_line is not None:
            result.conflicts.append(
                BindConflict(
                    line=line_no,
                    name=cleaned_name,
                    record_type=type_token,
                    reason=f"Exact duplicate of line {first_line} in this zone file.",
                    raw=raw_line,
                )
            )
            continue

        cname_reason: str | None = None
        for prior in result.records:
            reason = cname_exclusivity_conflict_reason(
                name=cleaned_name,
                record_type=type_token,
                zone_name=zone_name,
                other_name=prior.name,
                other_type=prior.record_type,
            )
            if reason is not None:
                cname_reason = (
                    f"{reason} (conflicts with line {prior.line} in this zone file)."
                )
                break
        if cname_reason is not None:
            result.conflicts.append(
                BindConflict(
                    line=line_no,
                    name=cleaned_name,
                    record_type=type_token,
                    reason=cname_reason,
                    raw=raw_line,
                )
            )
            continue

        seen_keys[key] = line_no

        result.records.append(
            ParsedBindRecord(
                name=cleaned_name,
                record_type=type_token,
                value=cleaned_value,
                ttl=ttl,
                line=line_no,
            )
        )

    # Foreign $ORIGIN must not leave relative names attributed to this zone.
    if any(
        conflict.reason.startswith("$ORIGIN") for conflict in result.conflicts
    ):
        result.records.clear()

    if (
        not result.records
        and not result.issues
        and not result.conflicts
    ):
        result.issues.append(
            BindIssue(
                line=0,
                message=(
                    "No supported resource records found. "
                    "Expected lines like: name TTL IN A 192.0.2.1"
                ),
            )
        )

    return result


def find_conflicts_with_existing(
    parsed: list[ParsedBindRecord],
    existing: list[models.DNSRecord],
    zone_name: str,
) -> list[BindConflict]:
    existing_by_key: dict[tuple, models.DNSRecord] = {}
    for row in existing:
        key = exact_duplicate_key(
            name=row.name,
            record_type=row.record_type,
            value=row.value,
            ttl=row.ttl,
            zone_name=zone_name,
        )
        existing_by_key.setdefault(key, row)

    conflicts: list[BindConflict] = []
    for record in parsed:
        key = exact_duplicate_key(
            name=record.name,
            record_type=record.record_type,
            value=record.value,
            ttl=record.ttl,
            zone_name=zone_name,
        )
        match = existing_by_key.get(key)
        if match is not None:
            conflicts.append(
                BindConflict(
                    line=record.line,
                    name=record.name,
                    record_type=record.record_type,
                    reason=(
                        f"Already exists in hosted zone as {match.name} "
                        f"{match.record_type} (id {match.id})."
                    ),
                )
            )
            continue

        for row in existing:
            reason = cname_exclusivity_conflict_reason(
                name=record.name,
                record_type=record.record_type,
                zone_name=zone_name,
                other_name=row.name,
                other_type=row.record_type,
            )
            if reason is not None:
                conflicts.append(
                    BindConflict(
                        line=record.line,
                        name=record.name,
                        record_type=record.record_type,
                        reason=(
                            f"{reason} (existing {row.name} {row.record_type} "
                            f"id {row.id})."
                        ),
                    )
                )
                break
    return conflicts


def insert_records_atomically(
    db: Session,
    *,
    zone_id: int,
    records: list[ParsedBindRecord],
) -> int:
    """
    Stage all records then commit once.

    On any exception (including the optional insert hook), the caller must
    roll back; this function does not commit on failure.
    """
    if not records:
        return 0

    for index, record in enumerate(records):
        db.add(
            models.DNSRecord(
                name=record.name,
                record_type=record.record_type,
                value=record.value,
                ttl=record.ttl,
                zone_id=zone_id,
            )
        )
        if _import_insert_hook is not None:
            _import_insert_hook(index, record)

    db.commit()
    return len(records)
