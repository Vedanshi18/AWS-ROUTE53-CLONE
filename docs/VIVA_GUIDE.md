# Route53 Clone — Viva Guide

Source-accurate answers for a short viva/demo. Keep answers short; point to files when asked.

## 1. Project objective and architecture

**Objective:** Clone core Amazon Route 53 console flows — sign in, manage hosted zones, manage DNS records — for learning/assignment use.

**Stack:** Next.js 16 (App Router) + TypeScript frontend · FastAPI + SQLAlchemy backend · SQLite by default.

**Layout:** `frontend/` (UI) · `backend/` (API + DB) · root `README.md`.

## 2. Frontend ↔ backend communication

- Browser loads Next.js on `:3000`.
- `frontend/src/lib/api.ts` calls FastAPI via `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8000`).
- Every request uses `credentials: "include"` so the `session_token` cookie is sent.
- CORS on the API allows the frontend origin (default `http://localhost:3000`; override with `CORS_ORIGINS`).

## 3. FastAPI routes and request flow

Entry: `backend/main.py` (`app = FastAPI(...)`).

Typical protected request:

1. Browser sends cookie → `get_current_user` Dependency.
2. Lookup `auth_sessions` by token; check expiry.
3. Load `users` row; inject as `current_user`.
4. Handler scopes zones by `owner_id == current_user.id`.
5. Pydantic schemas in `schemas.py` validate bodies; SQLAlchemy persists via `get_db`.

Public: `GET /`, `GET /health`, `POST /auth/login`.

Protected: `GET /auth/me`, all `/hosted-zones…` including nested `/records`.

## 4. SQLite schema and relationships

Models: `backend/models.py`. Default URL: `sqlite:///./route53.db` (`settings.get_database_url()`).

| Table | Key relationships |
| --- | --- |
| `users` | → `hosted_zones`, `auth_sessions` (cascade delete-orphan) |
| `auth_sessions` | FK `user_id` → `users.id` |
| `hosted_zones` | FK `owner_id` → `users.id`; → `dns_records` (cascade) |
| `dns_records` | FK `zone_id` → `hosted_zones.id` |

SQLite FKs enabled with `PRAGMA foreign_keys=ON` in `database.py`.

## 5. Authentication and cookies

- Login: SHA-256 password hash compared with `secrets.compare_digest`; creates `AuthSession` with `secrets.token_urlsafe(32)`.
- Cookie: `session_token`, `HttpOnly`, `Path=/`, 7-day lifetime.
- `COOKIE_SECURE` (default `false`), `COOKIE_SAMESITE` (default `lax`) from `settings.py`.
- Logout deletes session row and clears cookie.
- Demo user seeded on startup: `demo@route53.local` / `demo123`.

## 6. Hosted Zones and DNS Records CRUD

**Zones UI:** `/hosted-zones` — create/edit/delete modals, table actions.

**Records UI:** `/hosted-zones/[zoneId]` Records tab (deep link `/records` redirects there).

**API:** `POST/GET/PATCH/DELETE /hosted-zones` and `/hosted-zones/{id}/records[/{recordId}]`, plus `POST /hosted-zones/{id}/records/import` for atomic BIND import.

Supported types: A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA (single `value` string; TTL default 300).

## 7. Search, sorting, pagination

List endpoints accept `search`, type/status filters, `skip`, `limit` (default 10, max 100), `sort_by=name|created_at`, `sort_order=asc|desc`.

Frontend debounce ~300ms on filter changes; `PaginationBar` drives skip.

## 8. Owner authorization / IDOR prevention

- Every zone/record route uses `Depends(get_current_user)`.
- `get_hosted_zone_or_404(zone_id, db, current_user.id)` filters `owner_id`.
- Missing or non-owned IDs return **404** (not 403) so existence of others’ resources is not leaked.
- Records are always loaded through an owned zone first.

## 9. JSON / BIND export

Files: `frontend/src/lib/dns-export.ts`, `ExportRecordsMenu.tsx`.

- Fetches **all** pages of records for the current zone (client-side).
- JSON: `{ hosted_zone, record_count, records: [{name,type,ttl,value}] }`.
- BIND: `$ORIGIN`, `$TTL`, `IN` lines; TXT values quoted when needed.
- Filenames from sanitized zone name; empty zones still download a valid empty file.
- Does **not** modify server data.

## 10. Dark mode

- CSS variables in `globals.css` (`.dark` overrides AWS-inspired palette).
- `ThemeProvider` + `localStorage` key `route53-theme`.
- Boot script in root `layout.tsx` reduces flash; header toggle in `TopHeader`.

## 11. Keyboard shortcuts

`ShortcutsProvider` in console shell:

| Key | Action |
| --- | --- |
| `/` | Focus `[data-shortcut-search]` |
| `N` | Registered create action (zones/records pages) |
| `Escape` | Top escape handler (modal/help) |
| `?` | Help dialog |

Ignored while focus is in `input` / `textarea` / `select` / contenteditable (Escape still works).

## 12. Testing strategy and limitations

- Backend: `pytest` over `test_*.py` (auth, DNS CRUD/validation, BIND import, bulk delete, hardening/IDOR, settings, Postgres readiness) — currently 90+ tests.
- Frontend: ESLint, `tsc --noEmit`, `npm run test` (unit), `next build`.
- Manual/browser smoke for console UX and CRUD.

**Limitations:** unsalted SHA-256 passwords; placeholder nav sections (Dashboard extras, Health checks, Traffic policies, Resolver, Profiles, DNSSEC, Tags); SQLite on ephemeral hosts is **not** durable without a volume.

## 13. Vercel deployment and SQLite persistence

- Next.js + FastAPI in **one** Vercel project is technically possible via **Vercel Services** (Beta) with `/api` public prefix + path strip so FastAPI keeps `/auth`, `/hosted-zones`, `/health`.
- Same-origin `/api` preserves HttpOnly cookies with `SameSite=Lax` + `Secure` on HTTPS.
- **BLOCKER:** Vercel Function filesystem is ephemeral (`/tmp` only, not shared, lost on cold start/scale/redeploy). Durable assignment SQLite **cannot** be guaranteed. Do not claim production persistence without changing hosting/DB rules.

---

## Likely evaluator questions

**Q: Why cookies instead of JWT in localStorage?**

A: HttpOnly cookie reduces XSS token theft; `credentials: "include"` + CORS origin allowlist enable credentialed cross-origin local setups.

**Q: How do you prevent accessing another user’s zone by ID?**

A: Every lookup includes `owner_id == current_user.id`; otherwise 404.

**Q: Where is the DB URL configured?**

A: `DATABASE_URL` env via `settings.get_database_url()`; default `sqlite:///./route53.db`.

**Q: Why is `psycopg` in requirements if you use SQLite?**

A: Deploy readiness — engine can accept Postgres URLs; local default remains SQLite. Assignment still uses SQLite.

**Q: Does export change data?**

A: No — read-only client download of existing records.

**Q: Can this run fully on Vercel with SQLite?**

A: Routing/auth can; **durable SQLite cannot** on Functions. Deployment with real persistence is blocked under current constraints.

**Q: What happens when a zone is deleted?**

A: SQLAlchemy `cascade="all, delete-orphan"` removes its DNS records.
