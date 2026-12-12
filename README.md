# AWS Route53 Clone

A learning-oriented clone of core Amazon Route 53 console flows: cookie-based authentication, hosted zone management, and DNS record CRUD.

## Architecture

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS |
| Backend | FastAPI + SQLAlchemy |
| Database | SQLite by default (`sqlite:///./route53.db` → `backend/route53.db` when started from `backend/`) |
| Auth | HTTP-only cookie `session_token` (7-day expiry; `SameSite` defaults to `Lax`) |

High-level flow:

1. Browser talks to the Next.js app (default `http://localhost:3000`).
2. Frontend calls the FastAPI API (default `http://localhost:8000`) with `credentials: "include"`.
3. Protected zone/record routes require a valid session cookie.
4. SQLAlchemy persists users, sessions, hosted zones, and DNS records (SQLite by default).

CORS on the API defaults to `http://localhost:3000` with credentials (override with `CORS_ORIGINS`).

## Features implemented

- Login / logout / session restore (`/auth/*`)
- Hosted zones UI: list, search, filter, sort, paginate, create, edit, delete
- DNS records UI nested under `/hosted-zones/[zoneId]/records`: list, search, filter by type, sort, paginate, create, edit, delete
- Supported record types: `A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`
- Owner-scoped access (zones/records return 404 for other users or missing IDs)
- **DNS records export** (JSON and BIND zone file) for the currently selected hosted zone
- **Dark / light theme** toggle in the console header (preference stored in `localStorage` as `route53-theme`)
- **Keyboard shortcuts**: `/` focus search, `N` create form, `Escape` close modal/help, `?` shortcuts help

Placeholder console nav links (Health checks, Traffic policies, Resolver, Profiles) are present in the shell but are not implemented as product features.

## Prerequisites

- Node.js 20+ (for the frontend)
- Python 3.11+ recommended (for the backend)
- Git

## Backend setup

```bash
cd backend
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1

# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Backend dependencies (`requirements.txt`): `fastapi`, `uvicorn[standard]`, `sqlalchemy`, `httpx`, `psycopg[binary]`.

`psycopg[binary]` is included so the engine can talk to PostgreSQL when `DATABASE_URL` is a Postgres URL. Local development still defaults to SQLite and does not require a Postgres server.

On startup the API:

- Creates tables if missing
- Ensures a demo user exists (see [Demo credentials](#demo-credentials))
- Enables SQLite foreign keys (`PRAGMA foreign_keys=ON`) when using SQLite

### Backend environment variables

Defined in `backend/settings.py`. There is **no** required backend `.env` file for local development.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | No | `sqlite:///./route53.db` | SQLAlchemy database URL. Empty/unset uses the SQLite default. `postgres://` and `postgresql://` are normalized to `postgresql+psycopg://`. |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated allowed origins for credentialed CORS. `*` is rejected. |
| `COOKIE_SECURE` | No | `false` | When `true`/`1`/`yes`/`on`, sets the session cookie `Secure` flag (needed for HTTPS). |
| `COOKIE_SAMESITE` | No | `lax` | Session cookie `SameSite` value: `lax`, `strict`, or `none`. |

With the default SQLite URL, the database file is `backend/route53.db` when the API is started from the `backend/` directory. The `*.db` file is gitignored.

Useful URLs:

| URL | Purpose |
| --- | --- |
| `http://127.0.0.1:8000/` | API root message |
| `http://127.0.0.1:8000/health` | Health check |
| `http://127.0.0.1:8000/docs` | Swagger UI (OpenAPI) |
| `http://127.0.0.1:8000/redoc` | ReDoc |

## Frontend setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

Other scripts from `frontend/package.json`:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Run production build |
| `npm run lint` | ESLint |

### Frontend environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | No | `http://localhost:8000` | FastAPI base URL used by `frontend/src/lib/config.ts` |

Example (optional) `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

`.env` / `.env.*` files are gitignored (except `.env.example` if you add one later).

## Demo credentials

Created automatically when the backend starts (`backend/main.py`):

| Field | Value |
| --- | --- |
| Email | `demo@route53.local` |
| Password | `demo123` |

The login page pre-fills the demo email. Use the password above to sign in.

## Optional console features

### DNS records export

On `/hosted-zones/[zoneId]/records`, the **Export** menu downloads all records for that hosted zone (not only the current table page):

- **Export as JSON** → `{zone-name}-dns-records.json` with `name`, `type`, `ttl`, and `value`
- **Export as BIND zone file** → `{zone-name}.zone` (readable BIND-style content)

Empty zones still download a valid empty export file.

### Dark / light mode

The console header includes a **Dark** / **Light** toggle. The choice is stored in `localStorage` under `route53-theme` and restored on load (with a small boot script to reduce theme flash).

### Keyboard shortcuts

Available in the authenticated console (ignored while typing in inputs/textareas/selects, except Escape):

| Shortcut | Action |
| --- | --- |
| `/` | Focus the page search field (when present) |
| `N` | Open the create form on Hosted Zones or DNS Records |
| `Escape` | Close the open modal/dialog or the shortcuts help |
| `?` | Show the keyboard shortcuts help dialog |

A **?** button in the header also opens the help dialog.

## Database schema

### `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `email` | String(255) | Unique, indexed, required |
| `password_hash` | String(255) | SHA-256 hex digest of password |
| `created_at` | DateTime | Server default `now()` |

Relationships:

- `users` → `hosted_zones` (`cascade` delete-orphan)
- `users` → `auth_sessions` (`cascade` delete-orphan)

### `auth_sessions`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `token` | String(255) | Unique session token (cookie value) |
| `user_id` | Integer | **FK → `users.id`**, required |
| `expires_at` | DateTime | Required |
| `created_at` | DateTime | Server default `now()` |

### `hosted_zones`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `name` | String(255) | Required, indexed |
| `description` | Text | Optional |
| `zone_type` | String(20) | Default `"public"` |
| `is_active` | Boolean | Default `true` |
| `created_at` | DateTime | Server default `now()` |
| `owner_id` | Integer | **FK → `users.id`**, required |

Relationships:

- `hosted_zones` → `dns_records` (`cascade` delete-orphan)

### `dns_records`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `name` | String(255) | Required, indexed |
| `record_type` | String(10) | Required (API constrains to supported literals) |
| `value` | Text | Required (single string for all types) |
| `ttl` | Integer | Default `300` |
| `created_at` | DateTime | Server default `now()` |
| `zone_id` | Integer | **FK → `hosted_zones.id`**, required |

## Authentication

| Detail | Value |
| --- | --- |
| Cookie name | `session_token` |
| Flags | `HttpOnly`, `Path=/`; `Secure` from `COOKIE_SECURE` (default off); `SameSite` from `COOKIE_SAMESITE` (default `lax`) |
| Lifetime | 7 days (`max_age` + `expires_at`) |
| Public endpoints | `GET /`, `GET /health`, `POST /auth/login` |
| Protected endpoints | All `/auth/me`, `/hosted-zones…` routes (including nested records) |

Unauthenticated protected calls return `401` with detail `Not authenticated` or `Session expired`.

## API reference

Interactive docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

Pagination defaults used by list endpoints: `skip=0`, `limit=10` (max `100`).  
Sort fields: `sort_by=name|created_at`, `sort_order=asc|desc`.

### Public

| Method | Path | Auth | Body / query | Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/` | No | — | `{ "message": "Route53 Clone API is running" }` |
| `GET` | `/health` | No | — | `{ "status": "healthy" }` |

### Auth

| Method | Path | Auth | Request body | Notes |
| --- | --- | --- | --- | --- |
| `POST` | `/auth/login` | No | `{ "email": string, "password": string }` | Sets `session_token` cookie; returns `{ id, email }` |
| `POST` | `/auth/logout` | Cookie optional | — | Clears session row + cookie; `{ "message": "Logged out successfully" }` |
| `GET` | `/auth/me` | Yes | — | Current user `{ id, email }` |

### Hosted zones

| Method | Path | Auth | Query / body | Notes |
| --- | --- | --- | --- | --- |
| `POST` | `/hosted-zones` | Yes | Body: `{ "name": string, "description"?: string \| null, "zone_type"?: "public" \| "private" }` | `201`; default `zone_type` is `public` |
| `GET` | `/hosted-zones` | Yes | Query: `search`, `zone_type`, `is_active`, `skip`, `limit`, `sort_by`, `sort_order` | Owner-scoped list `{ items, total, skip, limit }` |
| `GET` | `/hosted-zones/{zone_id}` | Yes | — | Owner-scoped; `404` if missing |
| `PATCH` | `/hosted-zones/{zone_id}` | Yes | Body (all optional): `name`, `description`, `zone_type`, `is_active` | Partial update |
| `DELETE` | `/hosted-zones/{zone_id}` | Yes | — | Deletes zone and cascaded records |

### DNS records

| Method | Path | Auth | Query / body | Notes |
| --- | --- | --- | --- | --- |
| `POST` | `/hosted-zones/{zone_id}/records` | Yes | Body: `{ "name": string, "record_type": RecordType, "value": string, "ttl"?: number }` | `201`; default `ttl` is `300` (`>= 0`) |
| `GET` | `/hosted-zones/{zone_id}/records` | Yes | Query: `search`, `record_type`, `skip`, `limit`, `sort_by`, `sort_order` | Zone must be owned by caller |
| `GET` | `/hosted-zones/{zone_id}/records/{record_id}` | Yes | — | `404` if zone/record missing or not owned |
| `PATCH` | `/hosted-zones/{zone_id}/records/{record_id}` | Yes | Body (all optional): `name`, `record_type`, `value`, `ttl` | Partial update |
| `DELETE` | `/hosted-zones/{zone_id}/records/{record_id}` | Yes | — | `{ "message": "DNS record deleted successfully" }` |

`RecordType` literals: `A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`.

The API stores each record’s data in a **single `value` string**. It does not enforce IPv4/IPv6/MX/SRV format validation beyond non-empty trimmed strings and TTL ≥ 0.

## Running tests

From `backend/` with the virtualenv activated:

```bash
python -m unittest test_auth.py test_dns_records.py test_hardening.py test_settings.py test_postgres_readiness.py -v
```

Windows (venv python explicitly):

```powershell
.\.venv\Scripts\python.exe -m unittest test_auth.py test_dns_records.py test_hardening.py test_settings.py test_postgres_readiness.py -v
```

These suites cover authentication/session behavior, hosted-zone CRUD regressions, DNS record CRUD/filters/ownership, hardening cases (pagination bounds, sorting, blank names), env-driven settings (`DATABASE_URL`, CORS, cookies), and Postgres driver readiness.

## Frontend routes (console)

| Path | Purpose |
| --- | --- |
| `/login` | Sign in |
| `/` | Dashboard (console home) |
| `/hosted-zones` | Hosted zones management UI |
| `/hosted-zones/[zoneId]/records` | DNS records for one zone (includes Export) |

## Hosted demo

No hosted demo URL is configured in this repository. Local development uses `localhost:3000` (frontend) and `localhost:8000` (API).

## Project layout

```text
Route53-Clone/
├── README.md                 # This file
├── .gitignore
├── backend/
│   ├── main.py               # FastAPI app + routes
│   ├── models.py             # SQLAlchemy models
│   ├── schemas.py            # Pydantic request/response models
│   ├── database.py           # Engine/session (SQLite default; Postgres-ready)
│   ├── settings.py           # DATABASE_URL, CORS_ORIGINS, cookie settings
│   ├── requirements.txt
│   ├── test_auth.py
│   ├── test_dns_records.py
│   ├── test_hardening.py
│   ├── test_settings.py
│   └── test_postgres_readiness.py
└── frontend/
    ├── package.json
    └── src/
        ├── app/                 # Next.js App Router pages (+ theme boot in layout)
        ├── components/
        │   ├── auth/            # AuthProvider, AuthGuard
        │   ├── console/         # Shell, nav, header (theme + shortcuts entry)
        │   ├── dns-records/     # Records UI + ExportRecordsMenu
        │   ├── hosted-zones/    # Zones UI
        │   ├── shortcuts/       # Keyboard shortcuts provider + help dialog
        │   ├── theme/           # Dark/light ThemeProvider
        │   └── ui/              # Toast notifications
        └── lib/
            ├── api.ts           # Frontend API client
            ├── config.ts        # NEXT_PUBLIC_API_BASE_URL
            └── dns-export.ts    # JSON + BIND export helpers
```


## Notes

- `frontend/README.md` is the default create-next-app template and is **not** the project documentation. Use this root README instead.
- `docs/VIVA_GUIDE.md` is a short viva/demo Q&A aligned with this codebase.
- Do not commit secrets, local `.env` files, or `*.db` databases (already covered by `.gitignore`).
- Temporary local test directories matching `.tmp*/` are gitignored and should not be committed.
