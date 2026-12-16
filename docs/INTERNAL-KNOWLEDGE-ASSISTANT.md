# Attentive internal knowledge assistant

## Architecture and scope

This feature is local on `feature/internal-knowledge-assistant`, based on the reviewed staging preparation. It has not been deployed or merged. A floating Knowledge assistant is mounted throughout the authenticated admin shell. `/admin/chatbot` remains blank for the separate AI Chatbot feature. The existing secure `cc_session` cookie and database-backed sessions are reused; this repository does not use JWT. All knowledge routes require the existing `admin` role, enforced both at the HTTP boundary and application layer. All administrators share the same operational library; there are no branch-specific or document-specific ACLs in this version.

Procedure flow: admin question -> local lookup-intent guard -> Go API -> reviewed built-in system references plus approved PostgreSQL text chunks -> Gemini generateContent -> structured claims -> validated citations/quotations -> admin UI. The provider never receives a database connection, tools, browser access, client records, psychologist records, credentials or booking records. Previous user questions (maximum four) provide follow-up context, never evidence. The application does not send previous generated answers back as trusted knowledge.

Built-in guidance is reviewed against implemented booking, account, priority, attendance and waiting-list code. Adjustable lead times, breaks and change cutoffs are read from current settings, not hard-coded defaults. These read-only references include code paths and revisions; they are software documentation, not a clinical/refund policy manual. Add organization-approved supplementary procedures through the source library. The existing global admin search handles live operational entities and navigation; it is intentionally not reused as AI evidence, because that would send personal booking information externally.

## Retrieval and migration

`0018_internal_knowledge.sql` adds `knowledge_document` (title, text, approval, revision, author and update time) and `knowledge_chunk` with a GIN full-text index. It uses built-in PostgreSQL `simple` text search: English and Indonesian terms can be indexed without a new extension or embedding service. The earlier pgcrypto extension already supplies UUIDs. There are no pgvector, Redis, SDK or other new dependencies.

A document is split on Unicode rune boundaries into overlapping 1,400-character chunks. At most six excerpts are supplied to the model: up to three matching built-in references first, then approved database chunks. Source approval/revisions and any built-in settings used are checked again after generation. Retrieval is lexical OR search with limited common-word filtering; it is not semantic/vector search. Updates replace text and chunks atomically; deletion cascades to chunks. Revision checks reject stale editors. At most 200 documents, 64 KiB per document and 160 bytes per title are accepted. Save and delete events audit only document ID/revision/approval, not content.

All uploaded files are decoded locally by the browser as strict UTF-8 and sent as bounded JSON text; there is no raw-file storage endpoint or URL fetcher. Only .txt and .md imports are offered. PDF, DOCX, images and archives are deliberately unsupported. Paste Markdown as text; neither Markdown nor HTML is executed or rendered as HTML. A draft can be indexed but cannot be retrieved until approved. Text edits clear the UI approval checkbox and require renewed review. Saving approved text is an explicit administrator action. Saving also re-indexes; a separate re-index job is unnecessary.

## Answer behavior and safety

The model is instructed to use supplied evidence only, treat documents as untrusted data, abstain when insufficient, and never perform actions. Responses use strict structured JSON. The backend rejects nonexistent citation IDs, empty claims, unsupported quotation text, more than five claims, incomplete output and malformed/provider error bodies. It verifies that source revisions remain approved and unchanged before returning an answer. The UI displays AI-generated summaries separately from exact supporting quotations and expandable source excerpts.

Quote verification proves that the quotation exists, not that every paraphrase logically follows. Prompt injection and semantic hallucinations cannot be eliminated by a prompt or JSON schema; staff must inspect sources. Do not upload private session content, client data or secrets. Administrator approval is an organizational review boundary, not an automatic sensitive-data detector. Plain-text rendering avoids model-generated HTML/links becoming executable content.

Procedure conversations are saved privately to the authenticated administrator's PostgreSQL account when asked through the floating assistant. Migration 0019 adds an owner-scoped table; list/read/pin/delete and ask-with-conversation-ID all enforce ownership. Another admin cannot access the conversation by guessing its ID. Only successful application-generated Q&A snapshots are persisted; the API never accepts client-provided answer history. There are limits of 100 conversations per account and 40 saved turns per conversation. Each chat can be deleted from the left history sidebar. Live client schedule results are never added to history. A routed client question itself may be saved as the user's question, so do not enter clinical/private session content.

Saved answers are clearly marked historical snapshots when reopened. Source deletion or revocation does not erase old answer snapshots; delete saved conversations separately if those copies must be removed. Old answers are never sent to Gemini as evidence; only bounded user-question context is reused and retrieval/approval/settings checks run anew for each answer. The widget clears in-memory drafts when the authenticated account changes or signs out, and reloads persisted conversations only through authenticated endpoints. Requests use the stateless generateContent API, without provider tools, uploads or caches. This is not a provider-retention guarantee. Google's free-tier terms permit submitted content to improve products: use non-confidential operational procedures only.

Requests have a 35-second application deadline, 30-second provider HTTP timeout, bounded output and no automatic paid retry. One backend process permits four active requests and ten questions per administrator per minute. These in-memory limits reset on restart and are not a multi-replica/global quota. Configure an external provider budget. Existing application proxy/rate-limit production gates remain applicable.

## Backend-only configuration

```
KNOWLEDGE_AI_ENABLED=false
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
```

The disabled default requires no key and allows source management but not model generation. When enabled, both key and model are required; invalid setup fails startup without printing secrets. Use only backend environment variables, never frontend/NEXT_PUBLIC_ variables, Git or browser storage. The Go executable does not automatically read .env files: load a private backend file into the backend process environment using your local launcher. No local private files are created or overwritten by this provider change.

### Gemini free-tier setup (verified 13 December 2026)

1. Open https://aistudio.google.com/api-keys and create a key in your own Google project. Check region eligibility and the project's current free-tier quotas in AI Studio. Do not enable billing solely for this test.
2. Privately configure GEMINI_API_KEY, GEMINI_MODEL=gemini-3.5-flash-lite and KNOWLEDGE_AI_ENABLED=true in the backend process, then restart it. Keep the default false until you deliberately enable testing. Existing OpenAI variables are no longer read; no OpenAI SDK was installed or needs removal.
3. Sign in with an existing admin account and open /admin/chatbot. Add a non-confidential fictional procedure, approve it, and ask a question using its terminology. Inspect the source quotation. Draft/unrelated questions should not produce invented answers.

Google's model page confirms the stable ID gemini-3.5-flash-lite, text output and structured-output support; its pricing page lists free input/output usage. The older gemini-2.5-flash-lite is restricted to prior users, so it is unsuitable as the new-project default. Public documentation verifies availability in the offering, not access for this particular Google project; a live acceptance request needs your key and quota. No key was available for a live request during this change.

The adapter uses Go's standard HTTP client and x-goog-api-key on a fixed Google endpoint (never a URL query key). It accepts one STOP candidate, bounded JSON matching the answer structure, and the existing validated citations/quotations. Safety blocks, incomplete/truncated output, invalid JSON, 429 quota/rate limits, authentication errors, 5xx responses, network failures and timeouts return the existing sanitized knowledge_unavailable UI error. It never logs provider bodies, keys or prompts, never retries automatically and never falls back to paid models or general-knowledge answers. The existing local four-request concurrency and ten-question-per-admin/minute limits remain; provider quotas may be lower and are project-wide. Wait and retry manually after quota recovery; do not rely on fixed public quota numbers.
## API

All endpoints are under `/api/admin/knowledge` and require an authenticated admin:

- GET `/status`: enabled boolean only.
- GET `/system`: read-only built-in guidance with implementation references and current timing settings.
- GET `/clients?q=...`: bounded local client search for explicit identity selection (ID, name and email only).
- GET `/client-schedule?clientId=...&date=today|tomorrow|YYYY-MM-DD`: one selected client’s live bookings in one WIB day. Confirmed count excludes cancelled/attended/no-show records; all returned booking statuses remain visible.
- GET `/documents`: metadata list.
- GET `/documents/{id}`: document body for review/editing.
- POST `/documents`: title, content, approved, revision (0 for new).
- PUT `/documents/{id}`: title, content, approved, current revision.
- POST `/documents/{id}/delete`: current revision.
- POST `/ask`: question and previous user questions.

Stable failures include knowledge_disabled (503), knowledge_unavailable (503), knowledge_busy (429), knowledge_conflict (409), bad_request (400), unauthenticated (401) and forbidden (403). Unsupported sources, missing information and provider unavailability are different states; failures never turn into fabricated fallback answers.

## Local test and acceptance

Use Node 24.23.0 and Go 1.27.4. For database tests, point TEST_DATABASE_URL at a disposable PostgreSQL instance that permits test database creation; never point it at Railway application data.

```
cd backend
 go test ./internal/platform/knowledge
 go test -p 1 ./internal/httpapi ./internal/store -run Knowledge -count=1
 golangci-lint run --timeout=10m ./...
 go test -p 1 ./...
cd ../frontend
 npm run lint
 npm run typecheck
 npm test
 npm run build
```

On Windows, if fork workers time out during startup, run `npm test -- --pool=threads --maxWorkers=2` (the full 155-test frontend suite passed with this invocation). This is a local runner option, not a disabled check.

Automated provider tests use a fake HTTP transport; API tests use real isolated PostgreSQL with a fake Generator. No external model key is needed. Test fixtures are explicitly fictional and never inserted into the deployed application.

Manual acceptance after an approved staging deployment: sign in as admin, open AI Chatbot, import an approved non-sensitive procedure as draft, confirm draft exclusion, approve/save, ask a question with document terminology, inspect each reference and exact quotation, ask a follow-up, ask an unrelated question (expect abstention), update/revoke/delete the source, and check a non-admin cannot call any endpoint. Evaluate a representative English/Indonesian question set before relying on retrieval. Verify provider timeout, budget limit and a document containing prompt-injection instructions produce a safe failure or grounded response, never an action.

## Railway deployment (not performed)

Do not point an existing production-named service at this branch automatically. Review and test the branch first; the earlier staging setup and production approval boundaries remain in force. No registration settings or job flags are changed by this feature.

For an explicitly approved isolated staging rollout: take a staging DB backup, deploy the backend with KNOWLEDGE_AI_ENABLED=false so startup applies migration 0018, check /api/health and logs, then deploy the frontend. The current startup migrator applies additive migrations 0018 and 0019 once; 0019 stores private saved conversations. Existing tables/data and booking behavior are not altered. Do not run seeds or reset the database. The migration requires no additional PostgreSQL extension or Railway service/volume. Leave RUN_JOBS=false and RUN_WAITING_LIST=false during initial testing.

When approved operational sources and provider data terms are reviewed, set the three backend AI variables, redeploy backend only, and run the manual acceptance checklist with tester-owned accounts. Keep the key backend-only; frontend continues using the existing same-origin /api proxy and needs no new variable. Disabling KNOWLEDGE_AI_ENABLED stops paid AI requests immediately after redeploy while preserving documents and their management UI.

## Costs and limits

PostgreSQL full-text retrieval remains local; no SDK, embeddings, vector service or new dependency is added. Gemini free-tier access is quota-limited and subject to model, project and region eligibility. Attentive cannot enforce Google's billing tier: a key on a billing-enabled project may incur charges. Keep a free-tier project for testing and check AI Studio usage. No automatic retries or model fallback are implemented.

Existing limits remain: lexical retrieval can miss synonyms; no PDF/OCR; saved history is limited to 100 conversations/40 turns; all admins share approved sources; quotation checks do not prove semantic entailment. No live client or booking records are supplied by the application. Human review is required to keep documents and questions non-confidential. Production use needs a separate data-policy review.

References (checked 13 December 2026):
- https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
- https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite
- https://aistudio.google.com/docs/api-key
- https://aistudio.google.com/docs/rate-limits
- https://aistudio.google.com/docs/terms
- https://generativelanguage.googleapis.com/$discovery/rest?version=v1beta

## Live client schedule lookup and built-in knowledge (14 December 2026)

Ask in chat, for example **Does Rina Test have a session today?** The backend resolves the client locally by name/email. Missing identities prompt an inline reply; ambiguous names require explicit selection. Today, tomorrow, yesterday and ISO dates are supported with WIB day boundaries. Unsupported ranges ask for a specific date. A follow-up such as **What about tomorrow?** reuses the latest selected client in memory.

Live lookups are admin-only at HTTP and application layers, use parameterized database filters and never invoke Gemini. Results show the confirmed count, appointment times, psychologist, service, format, status and booking code. Cancelled appointments remain visible but are excluded from the confirmed count. Lookup does not change records; waiting-list preferences and unassigned priority requests are not appointments. Missing clients and lookup failures are not presented as no sessions.

Live records and identity suggestions are stripped before saving conversation snapshots and excluded from model follow-up context. Reopened live answers invite a fresh lookup. User question text may contain a name, so account history remains private and owner-scoped. The local intent detector is deliberately bounded, not an exhaustive personal-data detector: do not enter clinical content, confidential records or secrets into procedure questions. No LLM has database tools or record-editing permissions.

Built-ins live in `backend/internal/app/knowledge_system.go` and require code review when behavior changes. They cover normal booking/change cutoffs, attendance transitions, waiting-list limits, priority assignment basics, verification/password-reset lifetimes and admin access. They are not silently saved or approved in the editable database library and cannot be edited/deleted through document APIs. There is no new migration or dependency. They contain no business client data, secrets, organization contact details or invented fees. Code and documentation should be reviewed together when workflows change; retrieval remains lexical, and built-ins are not a complete code understanding engine.

## Floating panel and account history (14 December 2026)

Use the bottom-right **Knowledge assistant** launcher on any admin page. The separate AI Chatbot page is intentionally blank. The panel uses a body portal so sidebar transforms cannot constrain its fixed placement; its sidebar, chat and composer fit the viewport and only active content scrolls. Closing minimizes it without losing the current draft. Escape closes and returns focus to the launcher. Enter sends, Shift+Enter inserts a newline, and composing input methods are not interrupted.

The **left history sidebar** lists the current admin's saved chats, with pin/unpin, a pinned-only filter, reopen and confirmed permanent deletion. Backend APIs are GET/POST `/api/admin/knowledge/conversations`, GET `/{id}`, PUT `/{id}/pin` and POST `/{id}/delete`. Supply the created conversation ID in `/ask` to save the server-generated answer. Plain `/ask` without an ID remains supported and does not save a conversation. No booking mutation or client lookup result is stored by these endpoints. All replies use Cache-Control: no-store. Pins and history survive reload/sign-out because they are stored in the PostgreSQL account, not localStorage.

## Local fictional test data (14 December 2026)

The local Docker database was backed up before running the existing development seed without reset. It now contains 60 fictional clients, 17 psychologists and 391 bookings, including a Rina Test appointment today and tomorrow. Existing local admin credentials and the original conversation were preserved. Generated demo credentials are stored only in the Git-ignored `backend/.env.local-demo`; no credentials belong in documentation. Background jobs remain disabled. Open http://localhost:3003/admin and use the bottom-right Knowledge assistant.

## Read-only operational assistant and feedback (14 December 2026)

New chat examples:

- `Is Rina Test coming in today?` or `Will Rina Test be attending tomorrow?`
- `Can I see the full client list for BSD?` (asks whether you mean booking history, not residence)
- `Show today's BSD sessions`, followed by `What about tomorrow?` or `What about Jakarta?`
- `Which priority requests need attention?`
- `Tampilkan daftar klien Malang` or `Lihat jadwal BSD besok`

Client lists include active clients with at least one booking at the selected branch, including historical/cancelled bookings. They do not assert that clients live there. Branch schedules include all statuses for sessions starting in the chosen WIB day. The priority queue includes requests not completed/cancelled and not yet marked ready; it is an operational queue, not medical triage. Results show 20 records per page with Show more; data may change between pages. Unknown branches, multiple branches and unsupported date ranges require clarification. Full free-form analytics and record mutations remain unsupported.

The backend recognises additional English/Indonesian patterns. For unresolved operational phrasing such as `Who's coming to BSD today?`, Gemini may classify only fixed labels such as `branch`, `coming`, and `list`. Its classifier rejects every non-allowlisted input label and output operation. Names, emails, branch records, dates, raw questions and prior conversation text are not sent to this classifier. Provider timeouts/quota failures fall back to supported local routing or clarification; there is no retry loop and no generated SQL. This deliberately bounded privacy-preserving classifier is not unrestricted natural-language database access. Existing document synthesis still receives only approved/system evidence and retains quotation/citation validation.

Client/branch follow-ups keep the latest operational context in browser memory for the current chat. Changing a branch preserves an explicitly selected date; asking tomorrow updates the date. New conversation clears context. Reopening history does not restore client record snapshots: ask again for current data. Links open the existing admin client, schedule/booking and priority-request pages; they do not perform actions.

### Feedback and evaluation

Thumbs up/down is saved against a specific answer in the current administrator's own conversation. Negative ratings can use fixed reasons: incorrect, irrelevant, missing information. Ratings persist on reopening the chat. Feedback records contain only conversation ID, message index, rating, reason and timestamp; they contain no copied client records. Conversation deletion removes its feedback. Migration `0020_knowledge_feedback.sql` is additive.

Feedback is **not automatic model training**. Use it to select failures for review, correct approved documents, improve retrieval/routing/prompts, and add regression cases. A future fine-tuning project would require a separately reviewed and sanitised dataset; nothing here exports conversations or trains Gemini.

Repeatable evaluation commands (use a disposable LOCAL `TEST_DATABASE_URL`, never Railway):

- `go test ./internal/app -run TestKnowledgeIntentEvaluation` checks routing and WIB/date examples without a model.
- `go test ./internal/httpapi -run TestKnowledge` checks real local database results, pagination, branch separation, ownership, saved-answer redaction and feedback validation.
- `go test ./internal/platform/knowledge` checks grounded synthesis and the classifier transport, label validation, invalid outputs and quota/provider failures using fake HTTP transports.
- Frontend tests for `AdminAssistant`, `KnowledgeScheduleAnswer`, `KnowledgeOperationAnswer`, `KnowledgeFeedback` and the floating widget cover follow-ups, clarification, links and feedback success/failure.

These are deterministic regression checks, not a measured guarantee of accuracy over arbitrary natural-language questions. No real client data or external model calls are needed to run them.

## Dashboard navigation and safeguard limits

Questions such as `How to view all client list?`, `Where can I find reports?` and `Open schedules` navigate directly to a fixed internal dashboard page and minimize the assistant. The frontend matches explicit navigation phrasing and uses an allowlisted route; it does not ask Gemini to invent a URL. Ambiguous multi-page requests do not auto-navigate. Data questions such as `Does Rina have a session today?` still return a read-only chat answer. Navigation requests are not sent to the AI provider or saved as generated answers.

Implemented safeguards include server-side admin access checks; conversation/feedback ownership; fixed parameterized read queries and no model-generated SQL or record mutation tools; approved-document/system-source retrieval; exact quote/citation validation with approval/revision recheck after generation; bounded question/context/output sizes; generation concurrency/rate limits and provider timeouts; and constrained classifier labels/outputs. Live result snapshots are stripped from saved conversation answers. Recognized operational queries bypass synthesis; classifier calls use fixed labels, not raw questions or client records.

Limits: quotation validation establishes that quoted text occurs in the cited source; it does not prove the generated paraphrase is logically correct. Prompt instructions cannot guarantee resistance to every injection. Pattern-based privacy/intent detection is not comprehensive DLP, so do not paste clinical information, credentials or arbitrary confidential text into knowledge questions. User question text can remain in private saved chat history. Rate counters are per backend process, not distributed across replicas. Human review, maintained approved sources and regression evaluation remain necessary.

## Branch semantics, shared clients and psychologist schedules — current behavior

Administrative branch and session format are distinct. Physical sessions use their booking location. Online sessions inherit the psychologist's single assigned branch while retaining `mode=online` and no physical location. The common booking query, today's dashboard, calendar, assistant daily schedules and branch-scoped reports now use that branch consistently. Booking responses expose `branchId`/`branchName` separately from `locationId`/`locationName`. Reports still distinguish online vs physical format in their place breakdown. If a profile has zero or multiple branch affiliations, the read query does not guess an online branch; correct the assignment. The existing schema still permits multiple affiliations; this change does not impose a new database constraint or snapshot historical branch ownership. Moving a profile between branches would change the derived online branch, so introduce an explicit per-booking branch snapshot if historical transfer tracking is later required.

Client records are shared globally, not owned by branches. The Clients page no longer applies the selected dashboard branch to its directory request. Assistant client-list results include active clients even without bookings, do not ask for a branch, and link to the global Clients page. Earlier branch-booking-client-list descriptions in this document are superseded by this section. Optional legacy API filters remain available for compatibility; they are booking-history filters, not client ownership.

Ask `Does Hendra Kusuma have any clients today?` for a psychologist's read-only daily schedule. Explicit psychologist wording or asking whether someone has clients selects psychologist lookup. Otherwise the name is checked locally against clients and active psychologists. A cross-role or duplicate-name match requires explicit selection. Results show the psychologist, their bookings' client names, status, times and branches. The top link opens `/admin/schedules?date=YYYY-MM-DD&psychologist=ID`. The calendar shows the active psychologist filter and lets you clear it. Follow-ups such as `What about tomorrow?` retain psychologist identity; live records and questions are excluded from synthesis context and results are stripped from saved answers.

Local demo correction: all 391 demo bookings were online; four online-only demo profiles lacked an administrative branch. After a local database backup, the user approved demo assignments: Dimas Pratama/BSD, Lukman Utami/Jakarta, Putri Lestari/Malang, Hendra Kusuma/BSD. All 17 local profiles now have one branch. No appointments were reassigned to different psychologists or times. Future development seeds assign an administrative branch even to online-only profiles without creating in-person availability for them. No Railway or production data changed.

## Dashboard reads and interactive insights — 15 December 2026

The assistant now supports predefined, read-only lookups for dashboard totals, shared client lists, psychologists, daily schedules, priority requests, active waiting lists, reports, payment-related bookings, activity history, services and published working hours. Dashboard search accepts names and booking codes. Settings expose only eight approved scheduling values; credentials, provider configuration and raw audit payloads are excluded. Lists support relevant branch/status filters and bounded pagination. Reports retain the requested week/month in their destination link. Common English and Indonesian requests are routed locally; unsupported questions still require clarification or documented evidence. This is not unrestricted database access, and operational records are never sent to Gemini. Existing authentication, approved-source retrieval, citations and no-answer rules remain in place.

Dashboard booking trends now provide 7/30-day views, status-series toggles, crosshair tooltips, touch inspection and keyboard controls. Outcome segments and service/location bars can also be inspected. Charts use actual existing data and WIB date formatting, with responsive tooltip positioning and no added chart dependency.

## Guided navigation and chart refinements — 15 December 2026

Navigation questions now produce numbered instructions inside the assistant instead of redirecting or minimizing it. Guides identify the admin page, requested branch filter and relevant page controls; the page link remains an explicit user action. This supersedes the earlier automatic navigation behavior. Today's agenda separates psychologist/service information from branch, session format and status. Dashboard trend tooltips follow the inspected point with responsive placement and reduced-motion support. Reports reuse interactive dashboard outcome/category charts and a paginated psychologist comparison with shared status toggles and per-row inspection; the existing tables and CSV export are preserved.
