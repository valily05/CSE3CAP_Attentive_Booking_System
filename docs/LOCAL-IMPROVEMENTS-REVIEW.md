# Local improvements review

These changes are local on `feature/internal-knowledge-assistant`. Nothing was committed, pushed or deployed. Railway and deployed data were not changed.

## Review in the running website

Open http://127.0.0.1:3003 and sign in with the existing local admin account, in the same tab.

| Page | What changed |
| --- | --- |
| `/admin/clients` | Sign-in account state beside each client; readable columns and contained scrolling on small screens; wrapping toolbar; keyboard-focusable table region. |
| `/admin/new` | Active, verification-pending, activation-pending and no-account labels with appropriate next steps. Sending an activation email updates the displayed pending state. |
| `/admin/settings` | Booking rules and reminder settings grouped into responsive panels; loading state and save-in-progress protection. Expand **Email delivery history** for searchable/filterable reminder and follow-up attempts and confirmed retries. |
| `/admin/history` | Previous and new session times on rescheduling entries, alongside the existing actor, time and booking code. |
| `/history` | A clear-filters action when a search finds nothing; branch shown with online session details. |
| Waiting-list modal and My bookings | Explains when notifications stop. Elapsed requests are removed on list access or worker processing using the WIB date. Requests for the current date remain until that day ends. |
| Knowledge assistant | Unsupported questions now have practical next steps and suggested questions. Existing approved-source, citation and access safeguards remain. |
| Shared forms | Native select arrows inset consistently, while preserving custom controls and forced-colour support. Missing schedule week translation fixed in both languages. |

## Delivery safety

- Migration `0022_delivery_status.sql` adds metadata only: status, attempt count, timestamps and client/booking references. It does not store message bodies, passwords, recovery tokens or provider errors.
- Existing delivery locks, booking-state checks, consent checks and successful-send deduplication are preserved.
- Admin-only retry requires explicit confirmation, a one-minute cooldown and fewer than three recent attempts (or a new day).
- Retried messages are rebuilt from current records. Cancelled or no-longer-due reminders and ineligible follow-ups cannot be sent by this action.
- Provider acceptance followed by an uncertain database commit remains pending for review; it is not offered for a blind retry.
- **Sent** means provider acceptance, not confirmed inbox delivery. Provider/network ambiguity cannot guarantee exactly-once inbox delivery.
- This activity table covers scheduled reminders and follow-ups. Account verification/activation retains its existing send controls.
- Background jobs remain disabled in the running local backend. Tests use fake senders, not real inboxes.

## Local database

A backup was saved outside Git at `work/before-local-improvements-20261219.dump` before the new migration was applied to the existing local Docker database on port 5434. No reset or reseed was performed. Tests use a separate disposable PostgreSQL instance on port 55439 and per-test databases.

## Staff accounts

See `STAFF-ACCESS-PLAN.md`. Provisioning remains deferred as requested. The plan defines branch-scoped permissions, backend enforcement, revocation and audit requirements. No staff privileges were granted.

## Main implementation files

- Backend: `internal/app/{admin,admin_waiting,jobs,waiting}.go`, `internal/httpapi/admin.go`, `internal/store/{admin,messages,waiting,delivery_status}.go`, migration `0022_delivery_status.sql`.
- Frontend: account-status component; admin clients/new booking/history/settings/email activity components and CSS; assistant fallback; waiting-list expiry copy; client history; global native-select styles; English and Indonesian messages.
- Regression coverage: delivery tracking, cooldown/cap/concurrency, cancellation-safe retry, authentication/confirmation, WIB midnight expiry and stale-notice cleanup, account states, rescheduling history, and frontend account/assistant/delivery interactions.

Screenshots are saved outside Git in `work/local-review-*.png`.

## Verification results

- Frontend lint and TypeScript checks passed; final `npm run build` passed (46 routes/pages generated).
- Frontend: 197 tests across all 38 files passed across runs. In the last complete-suite invocation, 37 files / 190 tests passed and Windows timed out starting the Header worker. The remaining Header file passed separately (7 tests). Therefore the single combined run did not exit cleanly, despite every file passing. No checks were disabled. Existing MSW missing-handler and Vite configuration warnings remain.
- Go lint: `golangci-lint run ./...` passed with 0 issues. An existing ignored one-off provisioning script was moved out of `backend/bin` to `work/local-tools/provision-admin/main.go`, so it is no longer incorrectly included as application source.
- Go: all application/domain/store/platform packages passed; the full HTTP suite passed with a longer timeout for this machine. The final new store regressions and cancellation/expiry/authentication API tests also passed separately against the isolated test database.
- Browser: clients, new booking, history, settings and reports checked at 1440px, 768px and 390px. No document-level horizontal overflow after the directory fix. Tables retain their own horizontal scrolling. No browser JavaScript errors were observed.
- Final health checks: backend `/api/health`, frontend `/api/health` proxy and frontend `/signin` returned HTTP 200. The backend log only showed an aborted navigation request (`context canceled`) in addition to startup, not an ongoing application failure.
- The separate test PostgreSQL instance was stopped after testing. The local app database, backend and Next.js development server remain running; scheduled jobs remain disabled.
