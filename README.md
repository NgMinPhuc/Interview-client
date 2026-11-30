# mockterm

Web front end for the IT interview conversational system: candidates practise
interviews in a chat, admins manage users and the card bank. Terminal look
(dark phosphor-green, light "paper" theme via `prefers-color-scheme`).

Talks to Identity and Interview services over gRPC-web (Traefik). The CV service
and `ai.AdminService` have no proto yet, so those ports are mocked.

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
| `VITE_API_MODE` | `mock` (default), `grpc` | validated at startup |
| `VITE_API_BASE_URL` | URL | Traefik gateway; required for `grpc` |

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
`gen` (`buf generate` from `proto/` into `src/gen/`, committed).

## Layout
```
proto/            Identity + Interview .proto copies (buf module)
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
- The CV service and `ai.AdminService` use interface-backed mock adapters until
  their `.proto` contracts land.
- Server-side checks are the real access control; guards only shape the UI.
