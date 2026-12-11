# Railway staging preparation

Status: preparation only. No Railway service, domain, environment, deployment, or production database was created or changed by this work.

## Scope and release boundary

Use the `feature/railway-staging` branch for this staging trial. Do not merge it into `main`, switch any production service, or reuse a production database without a separate approval. This branch must be available on GitHub before Railway can select it; publishing it is a separate action if it has not been pushed.

The existing local Compose topology, ports, database volume and Mailpit remain unchanged. Node is pinned to 24.23.0 in the frontend Dockerfile, CI, `.node-version`, `.nvmrc` and package engines. From `frontend/`, use your version manager before running `npm ci`.

## Three-service topology

Browser -> HTTPS frontend -> same-origin `/api/*` rewrite -> private backend -> private Postgres.

Client, admin and psychologist pages remain one Next.js application. There is no need to split dashboards into separate services.

| Setting | frontend | backend | Postgres |
| --- | --- | --- | --- |
| Source | this GitHub repository | this GitHub repository | Railway PostgreSQL 18 template/image |
| Root directory | `/frontend` | `/backend` | not applicable |
| Branch | `feature/railway-staging` | `feature/railway-staging` | not applicable |
| Builder | detected Dockerfile | detected Dockerfile | database image |
| Custom build/start commands | leave unset | leave unset | template defaults |
| Watch Paths | `/frontend/**` | `/backend/**` | not applicable |
| Port | 3000 | 8080 | template default |
| Healthcheck path | `/health` | `/api/health` | template default |
| Replicas | 1 | 1 | single-node initially |
| Sleeping/serverless | off | off | off |
| Public networking | frontend domain only | none | none except a temporary controlled import connection |
| Persistent volume | none required | none required | template-provided database volume |

## Dashboard instructions (do not execute until staging creation is authorized)

1. In Railway, create an **Empty Project** named `Attentive Staging`. Use a dedicated `staging` environment. If Railway initially creates a `production` environment automatically, create/select an empty `staging` environment before adding services; do not clone existing production services or variables. Keep all three staging services in the same region, preferably Singapore subject to the team's data-location approval.
2. Add a PostgreSQL service, name it exactly `Postgres`, and select PostgreSQL 18. Retain its persistent volume. Do not connect it to an existing Neon or production database. Keep public database networking disabled. Verify `server_version`, `server_encoding` (UTF8), and extension availability. Turn on backup schedules appropriate for staging and perform a restore rehearsal before any later production use.
3. Add two **Empty Services**, named exactly `backend` and `frontend`. Configure roots and variables before connecting their sources so a default, incompletely configured deployment cannot start first.
4. For `backend`, open **Settings -> Source**, set Root Directory `/backend`, connect this repository and select `feature/railway-staging`. Under build settings confirm the detected `/backend/Dockerfile`; leave command overrides empty. Set Watch Paths `/backend/**`.
5. In **backend -> Variables**, enter values from `deploy/railway-staging/backend.env.example`. Use Railway's variable reference picker for `DATABASE_URL=${{Postgres.DATABASE_URL}}`; do not paste a live URL into a tracked file. Fill all placeholders with staging-only values. Leave `ALLOW_DEV_SEED=no`, `RUN_JOBS=false` and `RUN_WAITING_LIST=false`. Configure `MAIL_ALLOWED_RECIPIENTS` with exact approved tester addresses. The Brevo sender must be verified. A placeholder key/sender will not work.
6. In **backend -> Settings -> Deploy**, set Healthcheck Path `/api/health`, Healthcheck Timeout 300 seconds, one replica, Serverless off, and an on-failure restart policy. Set `PORT=8080`; `HTTP_ADDR=:8080` is explicit and wins over PORT. Do not generate a public backend domain. Leave Pre-deploy Command empty: migrations already run before HTTP startup, and `./api` is a long-running server, not a migration-only command.
7. For `frontend`, configure Root Directory `/frontend`, the same repository/feature branch, detected Dockerfile, and Watch Paths `/frontend/**`. Add all variables from `deploy/railway-staging/frontend.env.example` **before the first build**, particularly `API_URL=http://${{backend.RAILWAY_PRIVATE_DOMAIN}}:8080`. Set one replica, Serverless off, Healthcheck Path `/health`, timeout 300 seconds, and leave build/start command overrides empty.
8. Enable **Wait for CI** on both application services. Review pending staged changes. When staging deployment is authorized, apply only the `staging` environment changes. Verify database startup, backend migration/health success, then frontend health success. A failed CI check must block the rollout rather than being bypassed.
9. In **frontend -> Settings -> Networking**, generate a Railway domain targeting port 3000. Set backend `PUBLIC_URL` to that exact `https://...` frontend address (no placeholder). Apply that backend variable change before account/email testing. Do not use localhost, a backend domain or a production domain.
10. Verify `/health` and the frontend-proxied `/api/health` both return 200 and contain no sensitive details. Verify login cookies are Secure/HttpOnly/SameSite and round-trip through the same-origin API proxy. Check the backend logs, but never copy keys or token-bearing links into a report.
11. Initialize approved fictional staging data only if needed, following the separate section below. Use no real clients. Keep reminder and waiting-list jobs off until the data and recipient boundary are reviewed.
12. When tester data is approved, set backend `RUN_WAITING_LIST=true`, then `RUN_JOBS=true`, leaving the replica count at one. Validate a matching waiting-list notification, repeated matching without duplicate delivery, reminder timing, and graceful restart. When unattended testing finishes, turn the jobs off if they are not needed.

The exact labels can move in Railway's UI; the required values and service boundaries above are the contract. Dashboard setup/deployment remains an approval step and has not been performed.

## Variables and email safety

- Frontend API_URL is a Docker build argument and becomes a Next.js rewrite. Private DNS is not queried during the build; requests resolve it at runtime. Changing API_URL requires rebuilding the frontend.
- API_URL must be an HTTP(S) origin without credentials, a path, query or fragment. It is server configuration, never NEXT_PUBLIC_API_URL.
- Backend listens on explicit HTTP_ADDR, otherwise `:${PORT}`, otherwise `:8080`; invalid ports fail before database initialization. The Docker runtime no longer forces HTTP_ADDR, so Railway PORT works without a command override. Compose still supplies HTTP_ADDR explicitly.
- PUBLIC_URL controls email links and is runtime configuration.
- MAIL_ALLOWED_RECIPIENTS is an optional comma-separated exact email allowlist. It is set in the staging example. No wildcard matching is permitted. Non-allowlisted messages fail before the provider is called. Without this variable, existing delivery behavior is unchanged. Use tester-owned mailboxes for signup/reset tests.
- Use a staging Brevo key/sender and approved test WhatsApp destination. Setting the allowlist does not make production data appropriate for staging.
- `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=15` leaves time for the API's 10-second shutdown. This is not a zero-downtime guarantee.

## Optional fictional data initialization

The final backend image intentionally contains only the API binary, not the Go toolchain or seed binary. Do not set the API service's start/pre-deploy command to seed or `go run`.

`cmd/seed` checks safety **before** connecting or migrating. It refuses APP_ENV/RAILWAY_ENVIRONMENT_NAME `production` or `prod`, requires ALLOW_DEV_SEED=yes, rejects remote targets unless APP_ENV=staging, and requires non-default valid SEED_STAFF_PASSWORD and SEED_CLIENT_PASSWORD in staging. Reset additionally requires ALLOW_RESET=yes. The ordinary `make seed` target explicitly opts in for local development, as does the local E2E setup script.

For an approved empty staging database, use a one-off local builder container (not a fourth deployed service):

1. Build tooling locally: `docker build --target builder -t attentive-staging-tools ./backend`.
2. Temporarily enable a Railway TCP proxy for **the staging Postgres service only**. Put its DATABASE_PUBLIC_URL into your local shell's DATABASE_URL, and set APP_ENV=staging, ALLOW_DEV_SEED=yes, and unique SEED_STAFF_PASSWORD/SEED_CLIENT_PASSWORD secrets. Never place these actual values in Git or command arguments.
3. Run: `docker run --rm -e DATABASE_URL -e APP_ENV -e ALLOW_DEV_SEED -e SEED_STAFF_PASSWORD -e SEED_CLIENT_PASSWORD attentive-staging-tools go run ./cmd/seed`.
4. Use the seed's fictional addresses and the supplied passwords. The seed logs addresses but no passwords. Do not rerun against populated data or use `-reset` casually. Remove the TCP proxy and clear temporary local secret variables immediately afterward. Set ALLOW_DEV_SEED back to no in any long-running context.

Do not run `railway run go run ./cmd/seed` assuming private hostnames will resolve locally. The runtime image also cannot run Go source. The optional public-profile importer separately reads a sibling frontend JSON file and is not packaged in this image; do not use it as an automatic pre-deploy command.

## PostgreSQL and migrations

Migrations 0001-0017 remain unchanged and embedded in the binary. Startup applies each unapplied migration transactionally before serving requests; existing migration records prevent reapplying them. New checks verify pgcrypto, btree_gist and the booking_no_overlap exclusion constraint on an isolated real PostgreSQL database. The existing suite covers repeat migration and competing bookings. Booking creation now retries a PostgreSQL deadlock only after its entire transaction has rolled back; attempts are bounded and the exclusion constraint still prevents overlapping bookings.

Use a direct database connection initially, not transaction-mode pooling: waiting-list synchronization uses a session-level PostgreSQL advisory lock. Do not run migrations from a Docker build (Railway's private network is runtime-only). Startup migration remains the staging mechanism; a dedicated release/migration command is a later production decision. Never restore an old production dump automatically when rolling back an application image.

## Single-instance jobs and known boundaries

The API owns reminders (15-minute ticks), follow-ups (after 09:00 WIB) and waiting-list processing (one-minute ticks). No Redis or new worker service is required. Database uniqueness protects reminders from duplicates; an advisory lock serializes waiting matching/delivery across overlaps. Existing tests exercise repeated reminder execution and waiting-list behavior.

Keep one backend replica. Redeploy overlap can briefly leave old/new processes running, so do not interpret the replica count as an exactly-once scheduler guarantee. Email provider acceptance and database acknowledgement cannot be made atomic. Reminder messages are currently recorded before sending and delivery failures are logged rather than durably retried; this pre-existing reliability limitation is not fixed by moving hosts. A durable email outbox and scheduler scaling review remain production gates. No real Brevo messages are sent by the automated tests.

## Verification commands

From frontend: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` using Node 24.23.0.

From backend: `go mod verify`, `golangci-lint run --timeout=10m ./...`, `go build ./...`, `go test -p 1 ./...` using Go 1.27.4. TEST_DATABASE_URL must target a disposable local PostgreSQL server with permission to create/drop test databases, never staging/production application data.

From the repository root:

- `docker compose config --quiet` (configuration check only; do not start/reset the existing stack).
- `docker build -t attentive-backend:railway-staging ./backend`.
- `docker build --build-arg API_URL=http://backend.railway.internal:8080 -t attentive-frontend:railway-staging ./frontend`.

CI retains all original checks and also builds both Linux Docker images. Results and any local tooling/network limitations are recorded in the final preparation report, not assumed from configuration alone.

## Later production approval

No production deployment is authorized. Before production: obtain green GitHub CI, perform Railway staging acceptance and backup restore tests, approve real directory/working-hour data, address proxy-aware rate limiting and email retry reliability, review access/feature flags for unfinished staff pages, then separately approve domain/data cutover. Production must deploy only reviewed main commits with passing CI.

## Railway references

- https://docs.railway.com/deployments/monorepo
- https://docs.railway.com/builds/dockerfiles
- https://docs.railway.com/networking/private-networking/how-it-works
- https://docs.railway.com/deployments/healthchecks
- https://docs.railway.com/deployments/github-autodeploys
