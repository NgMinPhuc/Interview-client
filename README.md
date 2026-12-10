# mockterm

Web front end for the IT interview conversational system: candidates practise
interviews in a chat, admins manage users and the card bank. Terminal look
(dark phosphor-green, light "paper" theme via `prefers-color-scheme`).

Talks to the Identity service (`identity.IdentityService`) over gRPC-web (Traefik).
Interview, CV and `ai.AdminService` have contracts but no backend yet, so those
ports stay on mock adapters (hybrid mode, below).

## Prerequisites
- Node 22 (`nvm use`, see `.nvmrc`), npm

## Run
```sh
npm ci
cp .env.example .env   # optional; defaults to mock mode
npm run dev            # http://localhost:5173, in-memory mock API
```
Mock logins: `dev@example.com` / `dev12345` (candidate), `admin@example.com` / `admin123` (admin).

## Environment (`.env.example`)
| Var | Values | Notes |
|---|---|---|
| `VITE_API_MODE` | `mock` (default), `grpc` | `grpc` = hybrid: only `auth` + `adminUsers` use gRPC |
| `VITE_API_BASE_URL` | URL | Traefik gateway; required when any port uses `grpc` |
| `VITE_API_MODE_AUTH`, `_ADMIN_USERS` | `mock`, `grpc` | per-port override |
| `VITE_API_MODE_INTERVIEW`, `_CV`, `_KB` | `mock` | `grpc` fails at startup (no backend yet) |

Hybrid mode: with `VITE_API_MODE=grpc` the Identity-backed ports (login, register,
refresh, profile, delete account, admin user list/role/status) are real; interview
sessions, CV and KB cards/jobs/ingest/stats remain in-memory mocks. Mocked ports run
as a fixed seeded user, independent of the real login. Add a port to `GRPC_PORTS`
in `src/api/index.ts` when its adapter lands.

Nothing in `.env` is secret: everything `VITE_*` ships to the browser.

## Routes & Features
- `/` — Terminal boot-log landing page and CTAs
- `/login`, `/register` — Auth forms with inline validation and safe relative `?next=` redirects
- Candidate workspace (requires auth, under `/app/*`):
  - `/app` — Interview chat workspace: session history sidebar, `PERSONALIZED` / `TOPIC` / `JD` session setup, streaming turn feedback (`StreamTurn`) with collapsible RAG sources
  - `/app/cv` — CV advisor and resume analysis workspace
  - `/app/reports` — Skill reports and session evaluation summaries
  - `/app/profile` — Candidate profile, display name edit, and account deletion
  - `/app/payment` — Billing & subscription plans (UI-only preview)
- Admin console (requires `ADMIN` role, under `/admin/*`):
  - `/admin` — Overview dashboard and summary stats
  - `/admin/users` — User search and role/status management
  - `/admin/kb` — Filterable KB card bank with reject action
  - `/admin/documents` — Ingest licensed Markdown documents into the knowledge base (mock-only)
  - `/admin/jobs` — Card build jobs and pipeline status
  - `/admin/telemetry` — System telemetry and latency metrics (UI-only preview)
  - `/admin/sandbox` — Prompt/model evaluation sandbox (UI-only preview)

## Docker
Multi-stage build (`node:22-alpine` → `nginx:1.27-alpine`) serving the SPA with gzip, immutable `/assets/` caching, security headers, and `/healthz`.

Build with the default in-memory mock API:
```sh
docker build -t mockterm .
```

Build against a live Traefik gRPC-web gateway:
```sh
docker build \
  --build-arg VITE_API_MODE=grpc \
  --build-arg VITE_API_BASE_URL=https://api.example.com \
  -t mockterm .
```

Run the container:
```sh
docker run --rm -p 8081:80 mockterm
```
Health check: `http://localhost:8081/healthz` returns `200 ok`.

## Scripts
`dev`, `build` (`tsc -b && vite build`), `preview`, `lint`, `typecheck`, `test`,
`gen` (`buf generate` from `proto/shared/` into `src/gen/`, committed; CI fails on drift).

## Shared proto contract
`proto/shared/` is a copy of the private `NgMinPhuc/Interview-proto` (common, identity,
interview, cv, plus `ai/admin_service` and `ai/session_state`); `proto/shared/SOURCE`
pins the ref and sha. Never edit it by hand. To bump:
```sh
scripts/sync-proto.sh <sha|tag|branch>   # uses ../Interview-proto if present, else `gh repo clone`
npm run gen
```

## Layout
```
proto/shared/     synced Interview-proto copy (buf module, see scripts/sync-proto.sh)
src/gen/          generated protobuf-es code (do not edit, not linted)
src/api/          types.ts (domain), ports.ts (interfaces), errors.ts (ApiError)
  mock/           in-memory fakes with seeded IT data
  grpc/           connect-web adapters, proto <-> domain mapping
  index.ts        composition root createApi(); ApiProvider.tsx -> useApi()
src/auth/         AuthProvider, useAuth(), RequireAuth / RequireRole
src/ui/           terminal primitives (TerminalWindow, Button, TextField, ...)
src/styles/       Tailwind v4 tokens (use tokens, no ad-hoc hex)
src/app/          router, App, 404
src/features/     landing, auth, chat, admin (lazy, one folder per feature)
src/test/         vitest setup, renderWithProviders / renderSignedIn
```

## Notes
- Access token lives in memory; the refresh token is in `sessionStorage` until
  the gateway offers an HttpOnly cookie endpoint.
- Interview, CV and `ai.AdminService` use interface-backed mock adapters until their
  backends land; `src/api/grpc/interviewMappers.ts` already maps their shared protos.
- Server-side checks are the real access control; guards only shape the UI.
