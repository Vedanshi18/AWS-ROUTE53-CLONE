# CloudSphere — AWS Route 53 Clone

Learning-oriented clone of core Amazon Route 53 console flows: cookie-based authentication, hosted zone management, and DNS record CRUD with an AWS console–inspired UI.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS |
| Backend | FastAPI + SQLAlchemy |
| Database | SQLite by default (`sqlite:///./route53.db` → `backend/route53.db` when started from `backend/`) |
| Auth | HTTP-only cookie `session_token` (7-day expiry; `SameSite` defaults to `Lax`) |

## Architecture

1. Browser loads the Next.js app (default `http://localhost:3000`).
2. Frontend calls the FastAPI API (default `http://localhost:8000`) with `credentials: "include"`.
3. Protected zone/record routes require a valid session cookie.
4. SQLAlchemy persists users, sessions, hosted zones, and DNS records (SQLite by default).

CORS on the API defaults to `http://localhost:3000` with credentials (override with `CORS_ORIGINS`). For local UI testing, open the app as `http://localhost:3000` (not `127.0.0.1`) so the cookie origin matches CORS.

```text
Browser  →  Next.js (UI / console shell)
                ↓  credentialed fetch
            FastAPI (auth, zones, records)
                ↓
            SQLite (or Postgres via DATABASE_URL)
```

## Features

### Mandatory

- Mock login / logout / session restore (`/auth/*`, HttpOnly cookie)
- Hosted zones: list, search, filter, sort, paginate, create, edit, delete
- Hosted zone details page with info panel, name servers, and Records / DNSSEC / Tags tabs
- DNS records for a zone: list, search, filter by type, sort, paginate, create, edit, delete
- Supported record types: `A`, `AAAA`, `CNAME`, `TXT`, `MX`, `NS`, `PTR`, `SRV`, `CAA`
- Client + server DNS value/name validation
- Owner-scoped access (other users’ resources return `404`)
- AWS-inspired console shell (top nav, grouped sidebar, breadcrumbs, flashbar)
- Tables, forms, Create/Edit record side pane, filters, pagination, notifications
- Responsive layout (collapsible mobile sidebar)

### Bonus (optional)

| Bonus | Status | Notes |
| --- | --- | --- |
| BIND zone file import | Implemented | Paste/upload zone file; atomic backend import (`POST /hosted-zones/{id}/records/import`); AWS-like conflict fail-closed |
| JSON export | Implemented | Downloads all records for the zone |
| BIND export | Implemented | Downloads a readable `.zone` file |
| Dark mode | Implemented | Account menu theme toggle; `localStorage` key `route53-theme` |
| Keyboard shortcuts | Implemented | `/` search, `N` create, `Esc` close, `?` help |
| Bulk operations | Implemented | Multi-select delete for zones and records (sequential API calls; partial failures reported) |

### Placeholders (assignment-allowed)

Dashboard intro, Health checks, Traffic policies, Resolver, Profiles, and zone **DNSSEC** / **Tags** tabs are Coming Soon placeholders — not real AWS services.

## Prerequisites

- Node.js 20+ (frontend)
- Python 3.11+ recommended (backend)
- Git

## Setup

### Backend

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

`psycopg[binary]` allows Postgres when `DATABASE_URL` is a Postgres URL. Local development defaults to SQLite.

On startup the API creates tables if missing, seeds the demo user, and enables SQLite foreign keys (`PRAGMA foreign_keys=ON`).

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Run production build |
| `npm run lint` | ESLint |

## Demo credentials

Created automatically when the backend starts:

| Field | Value |
| --- | --- |
| Email | `demo@route53.local` |
| Password | `demo123` |

## Environment variables

### Backend (`backend/settings.py`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | No | `sqlite:///./route53.db` | SQLAlchemy URL. `postgres://` / `postgresql://` normalized to `postgresql+psycopg://`. |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated origins for credentialed CORS. `*` rejected. |
| `COOKIE_SECURE` | No | `false` | Session cookie `Secure` flag (needed for HTTPS). |
| `COOKIE_SAMESITE` | No | `lax` | `lax`, `strict`, or `none`. |

### Frontend

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | No | `http://localhost:8000` | FastAPI base URL |

Example `frontend/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

## Hosted deployment (Railway)

Live demo (when deployed):

| Service | URL |
| --- | --- |
| Frontend | https://cloudsphere.up.railway.app |
| Backend | https://cloudsphere-backend.up.railway.app |

Typical Railway configuration:

- Two services: frontend (Next.js) and backend (FastAPI / uvicorn).
- Backend: set `CORS_ORIGINS` to the frontend origin, `COOKIE_SECURE=true`, and `COOKIE_SAMESITE=none` for cross-origin HTTPS cookies.
- Persist SQLite with a volume (e.g. mount `/data` and set `DATABASE_URL=sqlite:////data/route53.db`) so data survives restarts.
- Frontend: set `NEXT_PUBLIC_API_BASE_URL` to the backend public URL.

Do not commit secrets or production `.env` files.

## Database schema

### `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `email` | String(255) | Unique, indexed |
| `password_hash` | String(255) | SHA-256 hex digest |
| `created_at` | DateTime | Server default `now()` |

### `auth_sessions`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `token` | String(255) | Unique session token (cookie value) |
| `user_id` | Integer | FK → `users.id` |
| `expires_at` | DateTime | Required |
| `created_at` | DateTime | Server default `now()` |

### `hosted_zones`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `name` | String(255) | Required, indexed |
| `description` | Text | Optional comment |
| `zone_type` | String(20) | Default `"public"` |
| `is_active` | Boolean | Default `true` |
| `created_at` | DateTime | Server default `now()` |
| `owner_id` | Integer | FK → `users.id` |

### `dns_records`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `name` | String(255) | Required, indexed |
| `record_type` | String(10) | One of the nine supported types |
| `value` | Text | Single string (type-specific format) |
| `ttl` | Integer | Default `300` |
| `created_at` | DateTime | Server default `now()` |
| `zone_id` | Integer | FK → `hosted_zones.id` |

Relationships: deleting a user cascades sessions/zones; deleting a zone cascades records.

## API overview

Interactive docs: `http://127.0.0.1:8000/docs`

Pagination defaults: `skip=0`, `limit=10` (max `100`). Sort: `sort_by=name|created_at`, `sort_order=asc|desc`.

### Public

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/` | API running message |
| `GET` | `/health` | Health check |

### Auth

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/auth/login` | Sets `session_token`; returns `{ id, email }` |
| `POST` | `/auth/logout` | Clears session + cookie |
| `GET` | `/auth/me` | Current user (auth required) |

### Hosted zones

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/hosted-zones` | Create |
| `GET` | `/hosted-zones` | List (search / filters / pagination) |
| `GET` | `/hosted-zones/{id}` | Get one |
| `PATCH` | `/hosted-zones/{id}` | Update |
| `DELETE` | `/hosted-zones/{id}` | Delete (+ cascaded records) |

### DNS records

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/hosted-zones/{id}/records` | Create (validated) |
| `GET` | `/hosted-zones/{id}/records` | List (`search` matches name, type, value, TTL) |
| `GET` | `/hosted-zones/{id}/records/{recordId}` | Get one |
| `PATCH` | `/hosted-zones/{id}/records/{recordId}` | Update (validated) |
| `DELETE` | `/hosted-zones/{id}/records/{recordId}` | Delete |
| `POST` | `/hosted-zones/{id}/records/import` | Atomic BIND import (`{ "zone_file": "..." }`) |

## Frontend routes

| Path | Purpose |
| --- | --- |
| `/login` | Sign in |
| `/` | Dashboard |
| `/hosted-zones` | Hosted zones table |
| `/hosted-zones/[zoneId]` | Zone details (Records / DNSSEC / Tags tabs) |
| `/hosted-zones/[zoneId]/records` | Redirects to zone details Records tab |
| `/health-checks`, `/traffic-policies`, `/resolver`, `/profiles` | Coming Soon |

## Keyboard shortcuts

(Ignored while typing in inputs/textareas/selects, except Escape.)

| Shortcut | Action |
| --- | --- |
| `/` | Focus page search |
| `N` | Open create form (zones / records) |
| `Escape` | Close modal / help |
| `?` | Shortcuts help |

## Mock functionality and limitations

- **Authentication** is a simple demo login (SHA-256 password hash), not real IAM.
- **Name servers** on the zone details page show real **NS record values** when present. If none exist, the UI shows clearly labeled **mock placeholders** (not AWS-assigned servers and not used for real DNS).
- **Routing policy** is always **Simple**. Alias, weighted, failover, geolocation, and latency policies are not implemented.
- **DNSSEC** and **Tags** tabs are Coming Soon placeholders.
- **Bulk delete** uses sequential existing API calls. Partial failures are reported; already-written records are not rolled back automatically.
- **BIND import** uses a single atomic backend transaction (`POST /hosted-zones/{id}/records/import`, body `{ "zone_file": "..." }`). `$ORIGIN` must match the selected zone; `@` / relative CNAME/NS/PTR/MX/SRV targets expand under `$ORIGIN`; validation conflicts fail-closed (zero rows). Soft skips remain only for SOA/unsupported directives. **Restart the API** after pulling changes — a stale process on `:8000` can soft-skip `CNAME @` and ignore ownership rules.
- **Bulk selection:** the table checkbox selects the **current page only**. Use “Select all N matching records” for cross-page selection. Delete uses the full cached selection, not only the visible page.
- This clone does **not** serve real authoritative DNS on the internet.

## Running tests

Backend (from `backend/` with venv activated):

```bash
# Preferred (covers unittest modules + subtests)
pytest -q

# Also supported
python -m unittest discover -s . -p "test_*.py" -v
```

Frontend:

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run test
npm run build
```

## Project layout

```text
Route53-Clone/
├── README.md
├── backend/          # FastAPI + SQLAlchemy + tests
└── frontend/         # Next.js console UI
    └── src/
        ├── app/
        ├── components/   # auth, console, hosted-zones, dns-records, theme, shortcuts
        └── lib/          # api, validation, dns-export, bind-import
```

## Notes

- Root `README.md` is the project documentation (`frontend/README.md` is the default create-next-app stub).
- `docs/VIVA_GUIDE.md` has short viva/demo Q&A.
- Do not commit secrets, local `.env` files, or `*.db` databases (gitignored).
