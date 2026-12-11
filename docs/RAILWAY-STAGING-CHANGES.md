# Railway staging preparation changes

Branch: `feature/railway-staging`. Main and production remain unchanged. No services were created and nothing was deployed.

## Modified and added files

| File | Purpose |
| --- | --- |
| `.github/workflows/ci.yml` | Use the pinned Node version; retain all checks and add Linux Docker builds for both services. |
| `Makefile` | Explicitly opt the existing local seed target into the new guard. |
| `README.md` | Document pinned local Node tooling, seed safeguards, and the staging runbook. |
| `backend/.env.example` | Document APP_ENV, PORT, seed opt-in and the optional recipient allowlist. |
| `backend/Dockerfile` | Remove the forced HTTP_ADDR so Railway PORT can be honored; Compose continues to set its address. |
| `backend/cmd/api/config.go` | Explicit HTTP_ADDR > Railway PORT > local 8080, with valid port checks. |
| `backend/cmd/api/config_test.go` | Cover explicit addresses, Railway ports and malformed/range errors. |
| `backend/cmd/api/main.go` | Resolve and validate the listening address before database initialization. |
| `backend/cmd/seed/main.go` | Check safety before DB access; support unique staging passwords and stop logging passwords. |
| `backend/cmd/seed/safety.go` | Reject production, require opt-in and limit remote seeding to explicit staging with non-default passwords. |
| `backend/cmd/seed/safety_test.go` | Prove production refusal, local opt-in and guarded staging initialization without touching a DB. |
| `backend/internal/app/app.go` | Expose a DB readiness check to the HTTP layer. |
| `backend/internal/httpapi/health.go` | Add an anonymous timeout-bounded no-store readiness response without internal details. |
| `backend/internal/httpapi/health_test.go` | Check healthy and unavailable DB responses. |
| `backend/internal/httpapi/routes.go` | Register GET /api/health. |
| `backend/internal/platform/mail/allowlist.go` | Optional exact-recipient delivery boundary, with no new dependency and no behavior change when unset. |
| `backend/internal/platform/mail/allowlist_test.go` | Verify blocked recipients never reach the provider and reject wildcard configuration. |
| `backend/internal/platform/mail/brevo.go` | Keep provider selection intact behind the optional recipient safety wrapper. |
| `backend/internal/store/staging_compatibility_test.go` | Verify pgcrypto, btree_gist and booking exclusion on an isolated migrated DB. |
| `backend/internal/store/booking.go` | Retry fully rolled-back PostgreSQL deadlocks during concurrent booking attempts; retain the exclusion constraint and bounded attempts. |
| `backend/internal/store/store.go` | Expose pool Ping for readiness; existing migrations remain unchanged. |
| `backend/internal/store/waiting.go` | Fix the CI-required exported method comment. |
| `deploy/railway-staging/backend.env.example` | Isolated staging backend variable template; jobs and seed opt-in start off. |
| `deploy/railway-staging/frontend.env.example` | Non-secret Railway frontend build/runtime variable template. |
| `docs/RAILWAY-STAGING-CHANGES.md` | Complete preparation change inventory and verification record. |
| `docs/RAILWAY-STAGING.md` | Exact three-service dashboard setup, safe data initialization, checks and production boundaries. |
| `frontend/.node-version` | Pin local/CI Node to 24.23.0. |
| `frontend/.nvmrc` | Support nvm with the same pinned version. |
| `frontend/Dockerfile` | Use Node 24.23.0 consistently in dependency, build and runtime stages. |
| `frontend/e2e/prepare-db.sh` | Preserve the existing local E2E seed workflow by opting in explicitly. |
| `frontend/next.config.ts` | Validate API_URL as an HTTP(S) origin and normalize trailing slashes; keep the same-origin rewrite. |
| `frontend/package-lock.json` | Mirror package engines; no dependency versions added or upgraded. |
| `frontend/package.json` | Declare the supported Node 24.23+ / pre-25 runtime range. |
| `frontend/src/app/health/route.ts` | Lightweight no-store frontend health route without DB, auth or private network access. |
| `frontend/src/components/admin/Admin.test.tsx` | Fix a stale exact-text matcher while keeping the working-hours history assertion. |
| `frontend/src/components/admin/AdminOverview.tsx` | Stabilize the booking list dependency for useMemo; fix lint without changing displayed data. |
| `frontend/src/components/admin/AdminShell.tsx` | Read searchable branch names from the catalog rather than hard-coding locations. |
| `frontend/src/components/admin/DashboardAttention.test.tsx` | Match the existing Booking Insights behavior and retain Reports link verification. |
| `frontend/src/components/bookings/MyHistory.test.tsx` | Update the stale URGENT assertion to the current PRIORITY label. |

## Verification record

| Check | Result |
| --- | --- |
| Frontend lint, Node 24.23.0 | Passed |
| Frontend tests | Passed: 25 files, 150 tests |
| Frontend production build / TypeScript | Passed inside the Linux Docker build |
| Backend dependency verification | Passed: go mod verify |
| Go lint | Passed: golangci-lint, 0 issues |
| Go tests | Passed: go test -p 1 ./... against disposable PostgreSQL 18.7 |
| Concurrent same-slot booking | Passed: existing 10-client race test repeated 10 times |
| Backend Linux Docker build | Passed |
| Frontend Linux Docker build | Passed; runtime Node v24.23.0 |
| Runtime readiness and private API rewrite | Both /health and proxied /api/health returned 200/status ok |
| PostgreSQL compatibility | All 17 migrations, pgcrypto, btree_gist and booking exclusion verified |
| Backend graceful stop | Passed: exit code 0 |
| Local Compose configuration | Passed; docker-compose.yml unchanged |

GitHub-hosted CI has not been rerun because this branch has not been pushed. Local checks do not constitute a Railway deployment or production approval.

Local Windows CRLF normalization was needed for Go formatting checks; files with no Git content difference are not functional changes and are omitted from the inventory. No checks were disabled.

Existing npm audit findings remain: cross-spawn (critical Windows command-injection advisory) and a nested minimatch advisory. Dependency versions were not upgraded as part of this staging configuration change. Review these before production; passing builds are not a security certification.

Single-instance jobs retain their existing delivery limitations: reminder records precede mail delivery, failed sends lack a durable retry outbox, and rolling deployments can overlap processes. Keep staging jobs disabled initially and use the documented recipient allowlist before enabling them.

All database/API smoke tests use disposable local PostgreSQL and test email recorders. No real transactional mail was sent. Docker image builds are local only.
