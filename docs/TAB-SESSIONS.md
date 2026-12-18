# Browser-tab sign-in

Each browser tab signs in independently. Navigating or reloading within the same tab retains its session on browsers supporting Web Locks. New and duplicated tabs start signed out. Signing out revokes only the selected tab's session. Closing a tab releases its selector; server sessions still expire under the existing lifetime policy.

The frontend API client supplies `X-Attentive-Tab`, a random 32-character hexadecimal cookie selector. The backend reads and writes only `cc_session_t_<selector>` for that request. Authentication tokens remain in Secure, HttpOnly, SameSite=Lax cookies and the existing database-backed session store. Neither sessionStorage nor JavaScript receives the session token. Role and ownership checks remain on the backend. Invalid selectors are rejected. A tab-specific request never falls back to a browser-wide legacy cookie.

sessionStorage remembers the selector across same-tab navigation. A Web Lock prevents a duplicated tab from claiming its copied selector while the original tab is open. Browsers without Web Locks use a fresh selector per document instead, so a reload requires signing in again rather than inheriting another tab's login. Restored back-forward cached pages recheck their scope and account.

Older direct API clients without this header continue using the existing `cc_session` contract. Website requests always include the tab selector. Next.js proxy cookie checks are only optimistic routing; the API and RequireRole component determine access using the current tab's session.

No database migration, new dependency or environment variable is required. Deploy the backend before the frontend when rolling this change out. Existing browser-wide website sessions will require a fresh sign-in when the new frontend starts using tab-specific cookies.

Checks cover shared-cookie-jar admin/client sessions, independent logout, legacy-cookie isolation, invalid selectors, retained cookie security flags, selector copying and same-tab reload selection.
