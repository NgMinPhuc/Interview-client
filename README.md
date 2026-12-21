# mockterm

Terminal-themed web front end for the IT interview system (dark phosphor-green / light paper via `prefers-color-scheme`). Talks to Identity, Interview, CV, and `ai.AdminService` over gRPC-Web via Traefik; all 5 ports (`auth`, `adminUsers`, `interview`, `cv`, `kb`) support `mock` and `grpc` (`src/api/index.ts`).

## Run (Node 22, see `.nvmrc`)
```sh
npm ci && npm run dev   # http://localhost:5173 (in-memory mock API)
```
Mock logins: `dev@example.com` / `dev12345` (candidate), `admin@example.com` / `admin123` (admin).

## Environment (`.env.example`)
- `VITE_API_MODE`: `mock` (default) or `grpc` (all 5 ports).
- `VITE_API_BASE_URL`: Traefik URL or `/` path; required when any port uses `grpc`.
- `VITE_API_MODE_{AUTH,ADMIN_USERS,INTERVIEW,CV,KB}`: optional per-port `mock|grpc` override (hybrid mode; mocked ports run as a fixed seeded user).
- Nothing in `.env` is secret: all `VITE_*` values ship to the browser.

## Routes
- Public: `/`, `/login`, `/register` (safe `?next=` redirects).
- Candidate (`/app/*`, auth): `/app` (chat: `PERSONALIZED`/`TOPIC`/`JD`, `StreamTurn` + RAG sources), `/app/cv`, `/app/reports`, `/app/profile`, `/app/payment` (UI preview).
- Admin (`/admin/*`, `ADMIN`): `/admin`, `/admin/users`, `/admin/kb`, `/admin/documents`, `/admin/jobs`, `/admin/telemetry` & `/admin/sandbox` (UI previews).

## Docker
Multi-stage `node:22-alpine` → `nginx:1.27-alpine` with gzip, immutable `/assets/`, security headers, `/healthz`.
```sh
docker build --build-arg VITE_API_MODE=grpc --build-arg VITE_API_BASE_URL=https://api.example.com -t mockterm .
docker run --rm -p 8081:80 mockterm   # /healthz -> 200 ok
```

## Scripts & Shared Proto
- Scripts: `dev`, `build` (`tsc -b && vite build`), `preview`, `lint`, `typecheck`, `test`, `gen` (`buf generate` into `src/gen/`, committed; CI fails on drift).
- Proto: `proto/shared/` is synced from `NgMinPhuc/Interview-proto` (`proto/shared/SOURCE` pins ref/sha). Never edit `proto/shared/` or `src/gen/` by hand:
```sh
scripts/sync-proto.sh <sha|tag|branch> && npm run gen
```

## Notes
- Access token lives in memory; refresh token is in `sessionStorage` until the gateway offers an HttpOnly cookie endpoint.
- Server-side checks are the real access control; UI route guards only shape navigation.
