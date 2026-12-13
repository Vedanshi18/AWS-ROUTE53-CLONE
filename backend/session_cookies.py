"""
Session cookie helpers that work on Python 3.13+ Railway runtimes.

Starlette's Response.set_cookie(partitioned=True) relies on http.cookies
support for the Partitioned attribute, which lands in Python 3.14. On 3.13
that call raises ValueError. CloudSphere therefore builds Set-Cookie headers
explicitly for CHIPS (cross-site SameSite=None cookies).
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Response

from settings import session_cookie_attrs


def _format_expires(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT")


def build_set_cookie_header(
    *,
    name: str,
    value: str,
    max_age: int | None = None,
    expires: datetime | None = None,
) -> str:
    """
    Build a single Set-Cookie header value.

    ``value`` must already be URL-safe (no semicolons or whitespace). Session
    tokens from ``secrets.token_urlsafe`` satisfy this.
    """
    if any(ch in value for ch in (";", ",", " ", "\t", "\r", "\n")):
        raise ValueError("Cookie value must be URL-safe without separators")
    if any(ch in name for ch in (";", ",", " ", "\t", "\r", "\n", "=")):
        raise ValueError("Cookie name is invalid")

    attrs = session_cookie_attrs()
    parts = [f"{name}={value}"]
    if max_age is not None:
        parts.append(f"Max-Age={int(max_age)}")
    if expires is not None:
        parts.append(f"Expires={_format_expires(expires)}")
    parts.append(f"Path={attrs['path']}")
    # Never set Domain — host-only cookie for the API host.
    if attrs["secure"]:
        parts.append("Secure")
    if attrs["httponly"]:
        parts.append("HttpOnly")
    # Capitalize SameSite values the way browsers expect (None/Lax/Strict).
    samesite = attrs["samesite"]
    samesite_token = {"none": "None", "lax": "Lax", "strict": "Strict"}[samesite]
    parts.append(f"SameSite={samesite_token}")
    if attrs["partitioned"]:
        parts.append("Partitioned")
    return "; ".join(parts)


def set_session_cookie(
    response: Response,
    *,
    name: str,
    value: str,
    max_age: int,
) -> None:
    """Attach a session cookie, including Partitioned when configured."""
    header = build_set_cookie_header(name=name, value=value, max_age=max_age)
    response.headers.append("set-cookie", header)


def clear_session_cookie(response: Response, *, name: str) -> None:
    """Expire the session cookie with attributes matching the setter."""
    header = build_set_cookie_header(
        name=name,
        value="",
        max_age=0,
        expires=datetime(1970, 1, 1, tzinfo=timezone.utc),
    )
    response.headers.append("set-cookie", header)
