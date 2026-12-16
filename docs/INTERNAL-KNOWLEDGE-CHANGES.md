# Internal knowledge assistant changes

Branch: `feature/internal-knowledge-assistant`. Not deployed, pushed or merged. No live model calls or real database writes.

## Backend persistence and retrieval

Adds migration 0018, approved document storage, Unicode chunking, GIN full-text retrieval, atomic indexing, optimistic revisions and content-free audit events.

## Application and provider

Adds a read-only Gemini provider, strict evidence validation, explicit disabled configuration, bounded requests, per-admin request limits and source freshness checks. Wires the optional provider at API startup.

## API and authorization

Adds admin-only document management, setup status and question endpoints using existing session authentication. Adds stable sanitized errors without changing existing endpoints.

## Frontend

Replaces the chatbot placeholder with responsive chat, source references, follow-ups, draft approval, text/Markdown import, editing and confirmed deletion. Adds English and Indonesian copy using existing design tokens and icons.

## Tests

Adds provider contract/validation tests, real-PostgreSQL document/retrieval/API permission tests and React interaction/error tests. All knowledge fixtures are fictional and test-only.

## Configuration and docs

Adds disabled backend environment examples and a complete architecture/setup/testing/Railway/cost guide. No dependencies, real data, deployed settings or existing booking logic are changed.

## File inventory

- `backend/.env.example`
- `backend/cmd/api/main.go`
- `backend/internal/app/app.go`
- `backend/internal/app/knowledge.go`
- `backend/internal/httpapi/admin.go`
- `backend/internal/httpapi/knowledge.go`
- `backend/internal/httpapi/knowledge_test.go`
- `backend/internal/httpapi/server.go`
- `backend/internal/platform/knowledge/gemini.go`
- `backend/internal/platform/knowledge/gemini_test.go`
- `backend/internal/store/knowledge.go`
- `backend/internal/store/knowledge_test.go`
- `backend/migrations/0018_internal_knowledge.sql`
- `deploy/railway-staging/backend.env.example`
- `docs/INTERNAL-KNOWLEDGE-ASSISTANT.md`
- `docs/INTERNAL-KNOWLEDGE-CHANGES.md`
- `frontend/messages/en.json`
- `frontend/messages/id.json`
- `frontend/src/components/admin/AdminAssistant.module.css`
- `frontend/src/components/admin/AdminAssistant.test.tsx`
- `frontend/src/components/admin/AdminAssistant.tsx`

## Verification

| Check | Result |
| --- | --- |
| Frontend lint | Passed, existing strict configuration |
| TypeScript | Passed |
| Next.js production build | Passed with private API_URL build configuration |
| Frontend regression tests | 26 files / 155 tests passed; thread workers used to avoid Windows fork-startup timeouts |
| New knowledge UI tests | 5 passed |
| Go lint | Passed, 0 issues |
| Provider contract and validation tests | Passed; fake transport, no paid API calls |
| Real PostgreSQL knowledge API tests | Passed: CRUD/retrieval/answers, authorization/validation/disabled state, revocation during generation |
| Go application, storage, domain and provider packages | Passed in the broad run |
| Full HTTP regression package | Passed on clean rerun (202 seconds); initial broad HTTP run was interrupted by workstation suspension |
| Git whitespace check | Passed |

Initial database runs failed because the sandbox blocked the disposable local socket, not because of a deployed database. The final database run uses explicit local network access. No test checks were disabled, no configuration was committed to bypass failures, and no Railway/application data was used.

All Go packages passed across the broad package run and clean HTTP-package rerun. This is not a claim that the interrupted single broad command exited successfully. The new migration was applied only to disposable local test databases. No live provider acceptance call, GitHub CI run or Railway deployment was performed.

## Gemini replacement — 13 December 2026

Small provider-only replacement: `openai.go`/`openai_test.go` were replaced by `gemini.go`/`gemini_test.go`. The Generator interface, PostgreSQL retrieval, approval/revision checks, quotation validation, admin authorization and UI API remain unchanged. No dependency, Brevo file, live environment variable or Railway service was changed. The staging example is only a local template.

Files changed for this replacement:
- `backend/internal/platform/knowledge/gemini.go`
- `backend/internal/platform/knowledge/gemini_test.go`
- `backend/.env.example`
- `deploy/railway-staging/backend.env.example`
- `docs/INTERNAL-KNOWLEDGE-ASSISTANT.md`
- `docs/INTERNAL-KNOWLEDGE-CHANGES.md`

Verification for this replacement:
- `go mod verify`: passed.
- `go test -p 1 ./...`: passed, exit 0, against a fresh disposable local PostgreSQL cluster on 127.0.0.1:55434. The initial attempt used an absent role in an older disposable cluster; the fresh cluster rerun completed successfully. Both temporary servers are stopped.
- Gemini provider tests and focused package lint: passed, zero lint issues. Tests cover the request contract, evidence validation, abstention, disabled/missing configuration, unsafe model IDs, authentication/rate/quota/server failures, output blocks/truncation, malformed/oversized responses, cancellation and transport failures. No real API requests were made.
- Full Go lint: nonzero only for pre-existing CRLF formatting in `internal/app/knowledge.go`, `internal/platform/mail/brevo.go` and `internal/platform/mail/brevo_test.go`. Each file matches gofmt after CRLF-to-LF normalization. These files were left untouched; no linter rules were disabled.
- Frontend lint, TypeScript and Next.js production build: passed.
- Frontend unit suite: 137 tests in 24 files passed on the full run; two workers failed to start. Both affected files passed on a serial rerun (18 tests), completing all 155 tests across 26 files across the two runs. The initial full invocation was nonzero; no assertion was disabled.
- Playwright E2E: attempted but the existing Linux-style webServer command cannot execute on Windows. No browser E2E assertions ran. Its existing Docker/Mailpit/Linux prerequisites were not replaced or modified.
- Git whitespace check: passed.

Remaining acceptance: supply a backend-only Gemini key and test the model with fictional non-confidential procedures in the user's own free-tier project. Public Google documentation confirms `gemini-3.5-flash-lite` and its free-tier offering, but does not verify this user's account eligibility, available quota or real response quality. Free-tier data-use terms and lexical-retrieval limitations are documented in the setup guide. Nothing was committed, pushed, merged or deployed.

## Built-in guidance and private client schedules — 14 December 2026

Added six read-only system references reviewed against the implemented workflows, with implementation paths and current settings for booking lead time, breaks, change cutoff and waiting-list lead time. Reference content is separate from editable approved documents, and used timing settings are checked again after generation. The provider receives explicit system/document origin metadata; system behavior takes precedence for software constraints. No migration, document auto-approval or client-data import is introduced.

Added an admin-only client schedule lookup: bounded identity search, explicit selection for duplicate names, a single WIB calendar date, confirmed count, all booking statuses, appointment details and retrieval time. Queries use the existing application/store access checks and exact client ID filters. The lookup never calls Gemini and remains available when generation is disabled. The procedure chat locally redirects recognized client/day/identifier questions to the picker and excludes them from model follow-up context. This conservative guard is not an exhaustive detector for arbitrary sensitive text; the procedure box still must not contain private/clinical information.

Files changed for this addition:
- `backend/internal/app/knowledge_system.go` (new built-ins, intent guard and local lookup application methods)
- `backend/internal/app/knowledge.go` (built-in retrieval, source precedence, settings freshness and private question routing)
- `backend/internal/store/knowledge.go` (source origin/reference metadata only)
- `backend/internal/platform/knowledge/gemini.go` (trusted origin metadata and source precedence instructions)
- `backend/internal/httpapi/admin.go`, `backend/internal/httpapi/knowledge.go` (admin-only read endpoints)
- `backend/internal/httpapi/knowledge_test.go` (permission, privacy, disambiguation, date/status and built-in tests)
- `frontend/src/components/admin/KnowledgeClientLookup.tsx`, `KnowledgeClientLookup.test.tsx` (new lookup UI/tests)
- `frontend/src/components/admin/AdminAssistant.tsx`, `AdminAssistant.test.tsx`, `AdminAssistant.module.css`
- `frontend/messages/en.json`, `frontend/messages/id.json`
- `docs/INTERNAL-KNOWLEDGE-ASSISTANT.md`, `docs/INTERNAL-KNOWLEDGE-CHANGES.md`

Verification:
- Knowledge HTTP and Gemini tests: passed against isolated disposable local PostgreSQL; no app data was seeded by tests.
- Changed frontend UI suites: 8 tests passed; frontend typecheck and production build passed.
- Changed Go package lint: passed with zero issues. Full Go lint reports only the two pre-existing Brevo CRLF formatting issues; Brevo files were not modified.
- Focused frontend lint and Git whitespace checks: passed. An encoding issue in newly added translation strings was caught and corrected to UTF-8/LF before the final build.
- Local live acceptance: six built-in references returned; Gemini answered a rescheduling question using a cited system source without uploaded documents; a client-schedule question returned local lookup routing; authenticated assistant page returned HTTP 200.

The backend was restarted locally with both background jobs disabled and the frontend remains available at http://localhost:3003/admin/chatbot. The local application database contains the previously approved test admin but no clients/bookings, so live lookup will be empty until the tester adds local records. No application records were created for this addition. No commit, push, merge, deployment, Railway setting change or production connection was performed.

## Floating assistant and saved conversations — 14 December 2026

Moved the assistant into a fixed bottom-right launcher throughout the admin shell and left `/admin/chatbot` blank as requested. A body portal keeps the panel independent of sidebar layout. The panel fits the viewport, centers the empty-state group, keeps the composer visible and scrolls only its active content. Closing/Escape minimizes without losing an in-memory draft; Enter sends and Shift+Enter adds a line. The old approved-sources header label is removed.

Following explicit user preference, added account-saved conversations rather than session-only pins. Additive migration 0019 stores owner-scoped generated Q&A snapshots, with 100 conversations/account and 40 turns/conversation. The new Conversations tab supports reopening, pin/unpin, pinned-only filtering and confirmed deletion. Ownership is checked before generation and on every list/read/pin/delete operation, including between administrators. The API does not accept client-supplied answer snapshots. Client schedule results are not saved in conversations or sent to Gemini. Historical answers are labeled as snapshots; new answers always retrieve current sources. No localStorage transcript cache is used.

Files for this change: `backend/migrations/0019_knowledge_conversations.sql`; `backend/internal/store/knowledge_conversations.go`; existing knowledge application/HTTP routes and tests; `frontend/src/app/admin/chatbot/page.tsx`; `AdminShell.tsx`; new `KnowledgeAssistantWidget.tsx`, `.module.css` and `.test.tsx`; existing `AdminAssistant.tsx`, tests and CSS; English/Indonesian messages; and these knowledge docs.

Checks: knowledge/store/migration integration tests passed against disposable local PostgreSQL, including cross-admin denial and persistence after logout/login. All 11 focused frontend tests passed. Frontend lint, TypeScript, production build, backend build and changed-Go-package lint passed. Isolated Chrome checks at desktop 1440×1000 and mobile 390×844 confirmed the panel and composer fit, the welcome group is vertically centered, close works and the old label is absent. Screenshots were inspected locally. Migration 0019 was then applied through normal startup only to the local Docker application database; both app servers remain running and background jobs remain disabled. No Railway access, commit, push, merge or deployment occurred.

## In-chat schedules, left history sidebar and fictional local data — 14 December 2026

Replaced the separate Client schedules and Conversations tabs with local schedule answers in chat and an account-scoped left history sidebar. Missing names, duplicate names and unsupported dates receive inline clarification. Client records bypass Gemini, remain read-only, and are removed from persisted answer snapshots. Follow-up dates retain only the latest selected client in memory. Existing approval/citation checks and authentication remain intact.

Added `knowledge_chat_lookup.go`, `KnowledgeScheduleAnswer.tsx` and its tests; updated knowledge application/API tests, assistant UI/CSS/translations and this guide. Removed the standalone `KnowledgeClientLookup` component and tests. The local database was backed up and seeded without reset: 60 clients, 17 psychologists, 391 bookings. Existing admin and conversation preserved. No Railway connection or background jobs.

Fast-forwarded the feature branch to the newest published Brevo diagnostic commit `961c26a` without losing local changes. No new commit, push, merge commit or deployment. Focused backend integration/provider tests and changed Go package lint passed. Frontend lint, TypeScript, production build and 14 focused UI tests passed. Desktop/mobile browser checks passed. Pulled Brevo tests passed when allowed to use their temporary loopback test servers.

## Read-only operations, context, clarification, links and feedback — 14 December 2026

Added broader natural client-schedule phrasing, branch client lists based on booking history, daily branch schedules, and an open priority queue. All operational records remain local. An optional Gemini classifier receives only allowlisted intent labels; its output is constrained to existing operations. Local fallbacks and clarification handle provider failures. Added branch/date follow-ups, branch-association clarification, paginated chat results and links into existing admin screens.

Added owner-scoped answer feedback with fixed negative reasons and an additive migration 0020. The append operation now atomically returns the saved turn index, preventing concurrent requests from rating the wrong answer. Reopened chats load saved ratings; deleting a chat cascades feedback deletion. Feedback supports evaluation and future manual improvement, not automatic model training. Added deterministic routing/date evaluation and integration/provider/UI regression coverage.

Main files: `backend/internal/app/knowledge_operations.go`, `knowledge_evaluation_test.go`, existing knowledge input/saved-answer/lookup code; `backend/internal/store/knowledge_operations.go` and conversation persistence; `backend/internal/platform/knowledge/intent.go` and tests; knowledge HTTP handler/routes/tests; migration 0020; new frontend `KnowledgeOperationAnswer` and `KnowledgeFeedback` components/tests; existing assistant, schedule answers, CSS, translations and these docs. No new dependencies, Railway settings, provider credentials, Brevo behavior or booking mutation logic changed.

Validation: all Go tests passed against disposable local PostgreSQL, including the full HTTP/store suites. The focused assistant UI suite passed 20 tests, followed by a passing rerun of the 16 tests in the final modified UI files. TypeScript, frontend lint, production build and changed Go package lint passed (0 issues). Full repository Go lint additionally reports the two pre-existing Brevo CRLF/gofmt findings; no Brevo files were changed. A Windows standalone-build directory permission required rerunning the build with local file permissions; the final build succeeded.

Live local API and desktop/mobile browser checks passed for natural client schedules, branch association clarification, client-list pagination/links, priority queue, feedback persistence and saved-record redaction. Screenshots were inspected. Local migration 0020 applied through normal backend startup after a database backup. Counts stayed 60 clients, 17 psychologists, 391 bookings and the original conversation; only test-created chats/ratings were deleted. The disposable test cluster was stopped. The localhost frontend (3003), backend (8080) and Docker application database remain running; jobs disabled. No new commit, push, deployment, Railway change or production connection.

## Branch filter correction and psychologist schedule lookup — 14 December 2026

Diagnosed all 391 local demo bookings as online with NULL physical location, and four online-only profiles without branch affiliations. Applied user-approved local demo branch assignments after backup. Shared booking SQL now derives an online booking's branch only from a single psychologist affiliation; physical session locations retain priority. Added separate branch metadata to booking responses, used it in dashboard/calendar/assistant results, and aligned report filtering without losing online-format reporting. Calendar branch changes reset the location filter and select a psychologist from that branch.

Removed branch scoping from the Clients page and assistant client list, including clients without prior bookings. Added local psychologist name lookup, explicit role selection for ambiguous names, psychologist daily schedule answers, role-aware follow-ups and calendar deep links with visible/clearable psychologist filter. Seed generation now assigns one administrative branch to online-only profiles while keeping their availability online-only.

Checks passed: targeted Go API/store/app regression tests, domain reports/provider tests, changed Go package lint (0 issues), TypeScript, frontend lint and 21 focused UI tests. Real browser/API verification reconciled today's counts: BSD 3 + Jakarta 3 + Malang 3 = All branches 9. Verified shared Clients directory count 60, psychologist recognition and the filtered calendar link; screenshots inspected. Existing 391 bookings, 60 clients, 17 psychologists and original account/history preserved. No commit, push or deployment.

## Dashboard coverage and interactive charts — 15 December 2026

Added bounded workspace reads in app/store knowledge_workspace.go and extended assistant operation results, filters, safe internal navigation and pagination. General calendar questions no longer mistake “today” for a client name, and dashboard search commands take precedence over overview keywords. Report links preserve period/start; archived-client links preserve the archive filter. No new migrations or dependencies were required.

Added InteractiveTrendChart with crosshair/tooltips, status legend controls, 7/30-day range, touch and keyboard support. Existing outcomes and category charts now support inspection. Extended English/Indonesian labels and regression coverage. Local API verification passed all 14 dashboard lookup examples; desktop/mobile trend, legend, donut and bar checks passed. Frontend production build and changed Go-package lint passed. No commit, push, deployment or production connection was made.

## Guided navigation and report chart polish — 15 December 2026

Replaced automatic assistant navigation with numbered, localized page/filter instructions (KnowledgeGuide), retaining optional manual links. Added schedule/psychologist routing precedence and regression tests for remaining in the assistant. Refined the agenda information hierarchy, point-following chart cards, shared report donut/category interactions, and a bounded psychologist comparison. No backend, database, provider or deployment changes were needed for this refinement.

## Scope fixes and account activation — 16 December 2026

New Booking now spans the workspace, uses inset select arrows and supports account activation for an existing walk-in client. Activation verifies email ownership and lets the client set their own password; the original client ID and bookings remain intact. A self-signup/resend request for one unambiguous unlinked email sends the same activation flow. Migration 0021 supports a NULL admin actor for self-service requests. Local backup taken before applying it; no production migration.

The assistant's latest-session lookup handles possessive names and explicit role disambiguation, returning the most recent prior started non-cancelled session. The lookup bypasses Gemini and stays subject to admin authorization. History gained WIB date filters. Admin scheduling gained same-day availability and in-calendar booking/time-off dialogs.

Follow-ups now require consent before the first send, preserve consent until unsubscribe, and use neutral default copy with book/unsubscribe links. Scheduled delivery markers commit after provider acceptance under a transaction-scoped lock; known provider failures roll back for retry. A provider-accepted email followed by an ambiguous DB/network failure may still need manual reconciliation. Reminder HTML includes action buttons and online guidance. Admin Settings exposes only delivery metadata for the last 100 scheduled emails. Jobs remain disabled.

## Duplicate-client and real email delivery update — 16 December 2026

Admin client additions now reject an existing email with HTTP 409/client_exists, comparing case-insensitively after trimming whitespace. An email-scoped transaction lock prevents two simultaneous admin additions from creating duplicates. Existing records are preserved; shared names or phone numbers alone are not treated as duplicates. The form disables Add client while submitting, displays the duplicate message beside the fields, and offers a populated existing-client search.

At the user's explicit request, local registration and activation now share Brevo rather than the Mailpit override. Credentials were saved only in the already Git-ignored backend/.env.local; no secret values are included here. A single delivery-check email to the supplied sender address was accepted by Brevo (HTTP 201); this confirms provider acceptance rather than recipient inbox arrival. Scheduled jobs remain disabled. Railway settings and deployed services were not changed.

Verification: API duplicate, concurrent-store-add and existing activation tests passed; frontend duplicate/activation tests, type checks and lint passed. The live local API returned 409 for an existing fictional client and the browser displayed the duplicate message/search shortcut. No record was added by the live duplicate test. Existing duplicate records were not deleted or merged.
