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
- `/app` — Interview chat workspace (requires auth): session history sidebar, `PERSONALIZED` / `TOPIC` / `JD` session setup, streaming turn feedback (`StreamTurn`) with collapsible RAG sources, skill report, and CV advisor panel
- `/admin` — Admin dashboard (requires `ADMIN` role): summary stats, user search + role/status management, filterable KB card bank with reject action, and card build jobs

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
- Server-side checks are the real access control; guards only shape the UI.
