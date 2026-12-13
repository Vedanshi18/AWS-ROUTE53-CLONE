"""
DNS record name and RDATA value validation for the single `value` string field.

No schema changes — validates create/update payloads against the hosted zone.
"""

from __future__ import annotations

import ipaddress
import re
from typing import Literal

RecordTypeName = Literal[
    "A",
    "AAAA",
    "CNAME",
    "TXT",
    "MX",
    "NS",
    "PTR",
    "SRV",
    "CAA",
]

# Hostname / DNS label (underscore allowed for service labels such as _sip).
_LABEL_RE = re.compile(
    r"^(?:[A-Za-z0-9_]|[A-Za-z0-9_][A-Za-z0-9_-]{0,61}[A-Za-z0-9_])$"
)
_CAA_TAG_RE = re.compile(r"^[A-Za-z0-9]+$")


class DNSValidationError(ValueError):
    """Raised when a DNS name or value fails validation."""

    def __init__(self, message: str, *, field: str = "value"):
        super().__init__(message)
        self.field = field
        self.message = message


def normalize_zone_name(zone_name: str) -> str:
    return zone_name.strip().rstrip(".").lower()


def _strip_trailing_dots(name: str) -> str:
    return name.rstrip(".")


def _label_valid(label: str) -> bool:
    if label == "*":
        return True
    if not label or len(label) > 63:
        return False
    return bool(_LABEL_RE.match(label))


def _labels_valid(labels: list[str]) -> bool:
    if not labels:
        return False
    return all(_label_valid(label) for label in labels)


def is_valid_hostname(
    hostname: str,
    *,
    allow_trailing_dot: bool = True,
    allow_root_dot: bool = False,
) -> bool:
    """Validate a hostname / FQDN used as record RDATA (not zone-scoped)."""
    raw = hostname.strip()
    if allow_root_dot and raw == ".":
        return True
    if not raw or any(ch.isspace() for ch in raw):
        return False
    if raw == ".":
        return False
    if allow_trailing_dot:
        raw = _strip_trailing_dots(raw)
    elif raw.endswith("."):
        return False
    if not raw or len(raw) > 253:
        return False
    try:
        ipaddress.ip_address(raw)
        return False
    except ValueError:
        pass
    return _labels_valid(raw.split("."))


def validate_record_name(name: str, zone_name: str) -> str:
    """
    Validate a DNS record owner name for a hosted zone.

    Accepted:
    - Apex: "@" or the zone name (optional trailing dot)
    - Relative labels (single or multi): "www", "api.v1", "_sip._tcp", "*"
    - In-zone FQDNs: "api.v1.example.com", "*.example.com"
    - Trailing-dot absolute FQDNs that belong to the zone

    Rejected:
    - Absolute names (trailing dot) outside the hosted zone
    - Empty labels / invalid characters / malformed names
    """
    original = name.strip()
    if not original:
        raise DNSValidationError("Record name must not be blank.", field="name")

    zone = normalize_zone_name(zone_name)
    if not zone:
        raise DNSValidationError("Hosted zone name is invalid.", field="name")

    if original == "@":
        return original

    absolute = original.endswith(".") and original != "."
    normalized = _strip_trailing_dots(original).lower()
    if not normalized:
        raise DNSValidationError("Record name must not be blank.", field="name")

    if len(normalized) > 253:
        raise DNSValidationError(
            "Record name must be 253 characters or fewer.",
            field="name",
        )

    labels = normalized.split(".")
    if not _labels_valid(labels):
        raise DNSValidationError(
            "Record name contains invalid DNS labels.",
            field="name",
        )

    in_zone = normalized == zone or normalized.endswith("." + zone)
    if in_zone:
        return original.strip()

    if absolute:
        raise DNSValidationError(
            f"Record name must belong to hosted zone '{zone}'.",
            field="name",
        )

    # Relative name (single- or multi-label), including wildcards and underscores.
    return original.strip()


def validate_record_value(record_type: str, value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise DNSValidationError("Value must not be blank.", field="value")

    validators = {
        "A": _validate_a,
        "AAAA": _validate_aaaa,
        "CNAME": _validate_hostname_rdata,
        "NS": _validate_hostname_rdata,
        "PTR": _validate_hostname_rdata,
        "TXT": _validate_txt,
        "MX": _validate_mx,
        "SRV": _validate_srv,
        "CAA": _validate_caa,
    }
    handler = validators.get(record_type)
    if handler is None:
        raise DNSValidationError(
            f"Unsupported record type: {record_type}.",
            field="value",
        )
    return handler(cleaned)


def _validate_a(value: str) -> str:
    # Reject leading zeros (e.g. 01.2.3.4) and non-decimal forms explicitly.
    parts = value.split(".")
    if len(parts) != 4 or any(not part.isdigit() for part in parts):
        raise DNSValidationError(
            "A record value must be a valid IPv4 address.",
            field="value",
        )
    if any(len(part) > 1 and part.startswith("0") for part in parts):
        raise DNSValidationError(
            "A record value must be a valid IPv4 address "
            "(leading zeros are not allowed).",
            field="value",
        )
    try:
        address = ipaddress.IPv4Address(value)
    except ipaddress.AddressValueError as exc:
        raise DNSValidationError(
            "A record value must be a valid IPv4 address.",
            field="value",
        ) from exc
    # Keep the caller-provided textual form when it is already canonical enough.
    if str(address) != value:
        # Still accept equivalent dotted forms that ipaddress rewrites rarely;
        # prefer validated input when numerically equal.
        pass
    return value


def _validate_aaaa(value: str) -> str:
    if "%" in value:
        raise DNSValidationError(
            "AAAA record value must not include a zone/interface suffix "
            "(e.g. %eth0).",
            field="value",
        )
    try:
        ipaddress.IPv6Address(value)
    except ipaddress.AddressValueError as exc:
        raise DNSValidationError(
            "AAAA record value must be a valid IPv6 address.",
            field="value",
        ) from exc
    return value


def _validate_hostname_rdata(value: str) -> str:
    if not is_valid_hostname(value):
        raise DNSValidationError(
            "Value must be a valid hostname / domain name.",
            field="value",
        )
    return value.strip()


def _validate_txt(value: str) -> str:
    if value.count('"') % 2 != 0:
        raise DNSValidationError(
            "TXT value has unmatched quote characters.",
            field="value",
        )
    if len(value) > 4096:
        raise DNSValidationError(
            "TXT value must be 4096 characters or fewer.",
            field="value",
        )
    return value


def _validate_mx(value: str) -> str:
    parts = value.split()
    if len(parts) != 2:
        raise DNSValidationError(
            "MX value must be '<priority> <mail-server>', "
            "e.g. '10 mail.example.com' or '0 .'.",
            field="value",
        )
    priority_raw, host = parts
    try:
        priority = int(priority_raw)
    except ValueError as exc:
        raise DNSValidationError(
            "MX priority must be an integer between 0 and 65535.",
            field="value",
        ) from exc
    if priority < 0 or priority > 65535:
        raise DNSValidationError(
            "MX priority must be an integer between 0 and 65535.",
            field="value",
        )
    if host == ".":
        return f"{priority} ."
    if not is_valid_hostname(host):
        raise DNSValidationError(
            "MX mail-server must be a valid hostname or '.'.",
            field="value",
        )
    return f"{priority} {host}"


def _validate_srv(value: str) -> str:
    parts = value.split()
    if len(parts) != 4:
        raise DNSValidationError(
            "SRV value must be '<priority> <weight> <port> <target>', "
            "e.g. '10 5 5060 sip.example.com'.",
            field="value",
        )
    priority_raw, weight_raw, port_raw, target = parts
    try:
        priority = int(priority_raw)
        weight = int(weight_raw)
        port = int(port_raw)
    except ValueError as exc:
        raise DNSValidationError(
            "SRV priority, weight, and port must be integers.",
            field="value",
        ) from exc
    for label, number, upper in (
        ("priority", priority, 65535),
        ("weight", weight, 65535),
        ("port", port, 65535),
    ):
        if number < 0 or number > upper:
            raise DNSValidationError(
                f"SRV {label} must be between 0 and {upper}.",
                field="value",
            )
    if target != "." and not is_valid_hostname(target):
        raise DNSValidationError(
            "SRV target must be a valid hostname or '.'.",
            field="value",
        )
    return f"{priority} {weight} {port} {target}"


def _validate_caa(value: str) -> str:
    match = re.match(
        r'^(\d+)\s+(\S+)\s+("(?:\\.|[^"\\])*"|[^\s"].*)$',
        value,
    )
    if not match:
        raise DNSValidationError(
            "CAA value must be '<flags> <tag> <ca-domain>', "
            "e.g. '0 issue example.com' or '0 issue \"example.com\"'.",
            field="value",
        )
    flags = int(match.group(1))
    tag = match.group(2)
    ca_value = match.group(3)
    if flags < 0 or flags > 255:
        raise DNSValidationError(
            "CAA flags must be an integer between 0 and 255.",
            field="value",
        )
    if not _CAA_TAG_RE.match(tag):
        raise DNSValidationError(
            "CAA tag must be alphanumeric (e.g. issue, issuewild, iodef).",
            field="value",
        )
    if ca_value.startswith('"'):
        if len(ca_value) < 2 or not ca_value.endswith('"'):
            raise DNSValidationError(
                "CAA quoted value is malformed.",
                field="value",
            )
    return f"{flags} {tag} {ca_value}"


def validate_dns_record_payload(
    *,
    name: str,
    record_type: str,
    value: str,
    zone_name: str,
) -> tuple[str, str]:
    """Validate name + value together. Returns cleaned (name, value)."""
    cleaned_name = validate_record_name(name, zone_name)
    cleaned_value = validate_record_value(record_type, value)
    return cleaned_name, cleaned_value


def canonical_record_name(name: str, zone_name: str) -> str:
    """
    Absolute lowercase owner name without trailing dot for equality checks.

    "@" and the zone apex (with/without trailing dot) map to the zone name.
    Relative labels expand under the zone. Already-absolute in-zone names
    are lowercased and stripped of a trailing dot.
    """
    zone = normalize_zone_name(zone_name)
    original = name.strip()
    if not original or original == "@":
        return zone

    normalized = _strip_trailing_dots(original).lower()
    if normalized == zone or normalized.endswith("." + zone):
        return normalized
    return f"{normalized}.{zone}"


def canonical_domain_rdata(token: str, zone_name: str) -> str:
    """
    Zone-aware hostname normalization for duplicate identity.

    Mirrors BIND $ORIGIN expansion used on import so relative targets like
    ``www`` and absolute ``www.org.in.`` compare equal under the same zone.
    Preserves the DNS root target ``.``.
    """
    cleaned = token.strip()
    if cleaned == ".":
        return "."
    # Reuse owner canonicalization: @ / relative / absolute / trailing dots.
    return canonical_record_name(cleaned, zone_name)


def canonical_record_value(
    record_type: str, value: str, zone_name: str = ""
) -> str:
    """Normalize RDATA for exact-duplicate comparison (zone-aware for hostnames)."""
    cleaned = value.strip()
    rtype = record_type.strip().upper()

    if rtype == "A":
        return cleaned

    if rtype == "AAAA":
        try:
            return ipaddress.IPv6Address(cleaned).compressed.lower()
        except ipaddress.AddressValueError:
            return cleaned.lower()

    if rtype == "TXT":
        # TXT content is case-sensitive; only trim outer whitespace.
        return cleaned

    if rtype == "MX":
        parts = cleaned.split()
        if len(parts) != 2:
            return cleaned.lower()
        priority, host = parts
        if zone_name:
            return f"{priority} {canonical_domain_rdata(host, zone_name)}"
        return f"{priority} {_strip_trailing_dots(host).lower()}"

    if rtype == "SRV":
        parts = cleaned.split()
        if len(parts) != 4:
            return cleaned.lower()
        priority, weight, port, host = parts
        if zone_name:
            return (
                f"{priority} {weight} {port} "
                f"{canonical_domain_rdata(host, zone_name)}"
            )
        return (
            f"{priority} {weight} {port} "
            f"{_strip_trailing_dots(host).lower()}"
        )

    if rtype == "CAA":
        parts = cleaned.split(None, 2)
        if len(parts) != 3:
            return cleaned.lower()
        flags, tag, ca_value = parts
        return f"{flags} {tag.lower()} {ca_value}"

    if rtype in {"CNAME", "NS", "PTR"}:
        if zone_name:
            return canonical_domain_rdata(cleaned, zone_name)
        return _strip_trailing_dots(cleaned).lower()

    return cleaned.lower()


def exact_duplicate_key(
    *,
    name: str,
    record_type: str,
    value: str,
    ttl: int,
    zone_name: str,
) -> tuple[str, str, str, int]:
    """Identity tuple for exact duplicates (name+type+value+ttl)."""
    return (
        canonical_record_name(name, zone_name),
        record_type.strip().upper(),
        canonical_record_value(record_type, value, zone_name),
        int(ttl),
    )


def cname_exclusivity_conflict_reason(
    *,
    name: str,
    record_type: str,
    zone_name: str,
    other_name: str,
    other_type: str,
) -> str | None:
    """
    RFC-style CNAME exclusivity: a CNAME owner cannot coexist with any other
    record at the same normalized owner name (including another CNAME).

    Returns a human-readable reason when ``(name, record_type)`` conflicts with
    ``(other_name, other_type)`` under ``zone_name``, otherwise None.
    """
    owner = canonical_record_name(name, zone_name)
    other_owner = canonical_record_name(other_name, zone_name)
    if owner != other_owner:
        return None

    incoming = record_type.strip().upper()
    existing = other_type.strip().upper()
    if incoming == "CNAME":
        return (
            f"CNAME record at '{name}' conflicts with existing "
            f"{existing} record at the same owner name. A CNAME owner "
            "cannot coexist with other record types (or another CNAME)."
        )
    if existing == "CNAME":
        return (
            f"{incoming} record at '{name}' conflicts with an existing "
            "CNAME at the same owner name. A CNAME owner cannot coexist "
            "with other record types."
        )
    return None


def records_are_exact_duplicates(
    *,
    left_name: str,
    left_type: str,
    left_value: str,
    left_ttl: int,
    right_name: str,
    right_type: str,
    right_value: str,
    right_ttl: int,
    zone_name: str,
) -> bool:
    return exact_duplicate_key(
        name=left_name,
        record_type=left_type,
        value=left_value,
        ttl=left_ttl,
        zone_name=zone_name,
    ) == exact_duplicate_key(
        name=right_name,
        record_type=right_type,
        value=right_value,
        ttl=right_ttl,
        zone_name=zone_name,
    )
