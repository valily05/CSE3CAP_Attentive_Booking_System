# Group 09 completion review

Reviewed: 15 December 2026, Asia/Jakarta. Branch: feature/internal-knowledge-assistant.

## Conclusion

The project has substantial implementation for all ten Group 09 feature areas, but it is not yet safe to claim every brief objective is complete. Code presence, automated tests, actual email delivery and stakeholder acceptance are separate evidence. This review does not certify production readiness.

Sources: Scope update (Sorry!).pdf, especially sections 7, 12 and 13 (pages 5, 8 and 9), and Attentive Appendix - feature details.pdf, G09-1 through G09-10 (pages 1-5). Group 05 payment/invoice objectives are not Group 09 obligations. Any later stakeholder-approved scope changes should be documented against these findings.

## Requirement checklist

| Objective | Assessment | Repository evidence / remaining work |
|---|---|---|
| G09-1 Signup and login | Core implemented; provisioning gap | Signup is client-only; email verification/reset, required privacy, initially unchecked check-in checkbox, password hashing, role boundaries and 5-attempt/15-minute lockout have code/tests. No admin-facing creation workflow for psychologist/admin login accounts was found: current psychologist directory lists profiles and working-hours links; seed/test helpers create staff users. Complete or document the authorized provisioning process. |
| G09-2 Find a psychologist | Core implemented | Public directory has active-only filtering, services, formats, locations, profiles and next availability. Validate the exact child/teen + in-person + BSD combination with representative demo data and record the result. |
| G09-3 Hours and My schedule | Core implemented; acceptance pending | HoursEditor and ScheduleList exist, with weekly hours, time off/blocks, own-booking visibility and attendance actions. Backend tests cover unavailable days, first-name scoping and warnings after hours changes. Do not equate unfinished visual polish with absence of the underlying feature; test this flow with real psychologist reviewers using fictional records. |
| G09-4 Booking | Core implemented; timed acceptance pending | Service-length slots, breaks, WIB, 24-hour client lead, immediate confirmation/code/email and database overlap exclusion exist. Tests include concurrent booking and one winner. Record a real two-browser demonstration and the under-two-minute booking task. |
| G09-5 Reschedule/cancel | Core implemented | Client cutoff policy (08:00 WIB; previous midnight for earlier sessions), slot release, owner checks, optional reason and client/psychologist email paths have code/tests. Actual provider delivery still needs a controlled inbox test. |
| G09-6 Reminders | Partial / delivery acceptance pending | 15-minute worker, configurable 24-hour/2-hour offsets, confirmed-only candidates and per-booking message deduplication exist. Local jobs deliberately remain disabled. Current reminder body renders plain attend/reschedule links rather than the two requested HTML buttons; online reminders point to bookings rather than carrying a dedicated join instruction/link. Messages are recorded before provider delivery and send errors are logged without retrying the reserved reminder: verify recovery from mail failure. |
| G09-7 Visit history | Partial UI compliance | Shared history storage and role scoping exist. MyHistory supports search/status but currently has no From/To date controls, although backend date filters exist. Psychologist schedule is a weekly list and the shared history route is role-aware; verify that the psychologist-facing navigation and client-history task are discoverable and meet the required date/status workflow. |
| G09-8 Inactivity follow-up | Not compliant with supplied brief | FollowUpEligible allows a first message when OptedIn=false and LastFollowUpAt is zero; jobs_test explicitly expects the non-consenting client to receive it. The brief requires consent before every follow-up, including the first. RunFollowUps also clears consent after sending, requiring re-opt-in; this differs from persistent opt-in plus cooldown in the appendix. Default follow-up text mentions the last session and the HTML actions are keep-subscribed/unsubscribe, with no Book a session action. Restore the required consent gate, neutral copy and booking/unsubscribe links, or obtain a documented revised scope. Editable templates and one-click unsubscribe do exist. |
| G09-9 Admin calendar | Core implemented; workflow gaps | Day/week calendar, filters, create/move/cancel/attendance, hours/block editor, settings and audit history exist. Create booking and block-time tasks currently use separate pages, so the strict all-from-one-calendar acceptance task is not demonstrated. New Booking uses the public slots endpoint, whose minimum-lead rule prevents selecting same-day slots, despite backend admin booking bypassing client lead limits. Preserve an authenticated admin availability/override workflow if the appendix's anytime admin exception is required. |
| G09-10 Reports | Core implemented | Week/month, sessions/cancellations/no-show rate, psychologist/service/location breakdowns, aggregate-only report payloads and CSV exist. Formula excludes cancellations; backend has hand-count/no-name assertions. Dashboard's type chart groups online/in-person; Reports must retain its separate location + online breakdown to satisfy the brief. |

## Highest-priority remaining tasks

1. Correct G09-8 consent and default email copy/actions before enabling any follow-up worker. Update the existing tests that currently encode the opposite consent requirement.
2. Complete/document admin staff-account provisioning; add history date filters and a clear psychologist history entry point.
3. Preserve same-day admin booking capability when using the new availability calendar, and make create/block actions accessible from the calendar workspace if strict single-screen acceptance is expected.
4. Verify reminder/change/confirmation email delivery using fictional recipients, including offline/provider-failure recovery and the required reminder actions. Do not enable the current follow-up job merely to test reminders.
5. Complete the human acceptance and handover evidence below.

## Required completion evidence not established from the repository

- Positive trial feedback from Attentive admin staff and 1-2 psychologists (Scope section 12).
- Recorded agreement with Group 05 on the four shared tables. The schema and README exist, but cannot prove that meeting/agreement happened.
- A finished nontechnical user guide for clients, psychologists and admins. README/setup/testing material exists; no dedicated full user guide was identified.
- Final demo and current test results covering the final version. The stored November test report is historical, not evidence of today's entire UI.
- A timed client booking task and an actual two-browser concurrency demonstration.

## Safety and limits

The brief permits fictional test records only, not real client data or therapy notes. The local dataset currently contains 17 psychologists, 60 fictional clients, 3 services and 463 bookings. No production database, Railway variables or background-job settings were changed for this review. No real emails were sent. Code review found a definite follow-up consent deviation; passing existing tests cannot override the written requirement. Production security, physical-device testing, load testing and stakeholder sign-off were not certified.

## Main evidence files

- backend/internal/httpapi/auth_test.go; backend/internal/app/auth.go
- frontend/src/components/auth/AuthForms.tsx
- frontend/src/components/staff/HoursEditor.tsx; ScheduleList.tsx
- backend/internal/httpapi/psychologist_side_test.go; admin_test.go
- backend/internal/httpapi/bookings_test.go; backend/internal/store/booking_test.go
- backend/internal/app/changes.go; backend/internal/store/history_test.go
- backend/internal/app/jobs.go; jobs_test.go; backend/internal/domain/notify/followup.go
- backend/internal/email/messages/en.json; id.json; backend/internal/email/email.go
- frontend/src/components/bookings/MyHistory.tsx
- frontend/src/components/admin/AdminCalendar.tsx; AdminDirectory.tsx; NewBookingAvailability.tsx
- backend/internal/app/slots.go; backend/internal/domain/reports/reports.go
- README.md; docs/testing/latest-report.md

## Verification performed for this review

Read both complete supplied documents and rendered the relevant requirements pages. Checked the current code against their requirements. The revised session summary passed live desktop/mobile wording and overflow checks. A fresh isolated backend test run found a failing existing assertion in TestAdmin_BooksForAWhatsAppClientAndMayBreakTheRules: it expects location=bsd to exclude online bookings, while the current branch-scoping implementation includes online bookings owned by a BSD psychologist. Reconcile physical-location versus owning-branch semantics and update the appropriate contract/regression coverage before calling the full suite green. This review does not hide or disable that failure. The same test aborts before its late-cancel assertion, so that run alone cannot prove the later assertions. A separate follow-up test explicitly expects a non-consenting client's first message and therefore cannot be used as proof of compliance with G09-8.

Final backend results: HTTP API suite failed on the single branch/location assertion described above; app, store, auth, booking, schedule, notify and reports packages passed (domain packages used cached passing results). Test databases were isolated and the disposable PostgreSQL server was stopped afterward. The actual local application database and app servers were left running. No compliance-related business rules were changed as part of this audit.

## Scope-gap implementation update — 16 December 2026

The consent, history and admin-booking gaps described above have now been addressed locally. Staff-account creation remains deferred at the user's request, and human acceptance/sign-off is still required.

- Follow-up eligibility requires explicit opt-in even for the first email; consent persists until unsubscribe. The neutral default email has booking and unsubscribe actions, with no mention of a previous session.
- Reminder HTML has attend and reschedule actions, plus online joining guidance. A transaction-scoped delivery lock commits the message marker only after provider acceptance. Provider failures roll back the marker and can retry; reminders continue processing other recipients after one delivery failure. Ambiguous provider acceptance followed by connection/commit loss cannot guarantee exactly-once inbox delivery and still needs reconciliation.
- History now has inclusive WIB From/To filters, in addition to search and status.
- An authenticated admin slots endpoint allows same-day availability without weakening the public client lead-time rules. Schedules can open booking and hours/time-off forms in dialogs and refresh the calendar afterward.
- Settings includes an on-demand, admin-only scheduled-email history (100 most recent metadata rows, no email bodies or tokens).
- The branch-filter test now follows the explicitly requested owning-branch semantics for online bookings.

Additional fixes: New Booking fills the workspace and has inset dropdown arrows. Account activation is available for an admin-created client record, gated by the client's request. Self-signup or resend for one unambiguous unlinked email sends an activation link for that same record; no existing details/bookings are transferred until the email owner redeems the one-time link and sets a password. Existing login accounts are not overwritten. Additive migration 0021 allows a NULL admin actor on self-requested activation tokens. It was applied only to the backed-up local development database.

Knowledge Assistant now recognizes latest/most-recent session phrasing and possessive names, keeps ambiguous people as explicit choices, and shows the latest previous started session rather than defaulting to today's schedule. Reads remain admin-only and local, with no operational records sent to Gemini.

Jobs remain disabled locally. No Railway settings, production database, Brevo provider configuration, commits, pushes or deployments were changed. The staff-account requirements below are a future checklist, not a feature implemented in this update.

### Staff-account checklist for later

Required by G09-1/G09-3/G09-7: accounts created by an administrator rather than public signup; distinct admin/psychologist roles; a psychologist account linked to the correct psychologist profile; own hours/schedule and authorized client records only; protected password hashes; password-reset email; login protection after five failures for fifteen minutes. Clients must never gain staff permissions through signup or profile changes.

Recommended implementation: individual staff email/name, explicit role, profile selection for psychologists, one-time invitation to set a password rather than shared/default passwords, activation/disable controls and audit entries. Staff phone is useful but is not separately mandated by the supplied staff-account requirements. No payment/invoice functionality is required for Group 09.

Verification for the 16 December update: targeted HTTP API/store/app/email/notify regressions passed, including admin/client authorization, both walk-in activation paths, original-booking preservation, activation token replay rejection, possessive latest-session names, delivery retry/deduplication and the minimum 30-day cooldown. Existing signup/login/reset and admin override regressions passed. Relevant frontend tests and new consent/date-filter tests passed; TypeScript, frontend lint/build and changed-package Go lint passed. Live desktop/mobile checks covered the full-width booking page, admin calendar, history dates, latest lookup, calendar dialogs and admin email metadata. Existing local counts stayed 60 clients and 463 bookings. Mailpit captures local test emails on localhost:8025. Staff-account provisioning and stakeholder acceptance remain outstanding. No scheduled worker was enabled.
