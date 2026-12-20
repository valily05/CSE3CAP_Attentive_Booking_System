# Local administrator roles

Implemented locally on `feature/internal-knowledge-assistant`; not deployed.

| Action | Admin | Super Admin |
| --- | --- | --- |
| Daily bookings, schedules, clients and reports | Existing access | Existing access |
| Read booking/reminder settings | Yes | Yes |
| Change global booking/reminder settings | No | Yes |
| Edit the follow-up email template | No | Yes |
| Invite/disable/enable administrators | No | Yes, with own password confirmation |

The account keeps `role=admin` for compatibility with existing operational endpoints. The separate Super Admin tier is stored in `app_user.is_super_admin`, constrained to administrative accounts, and derived from the database on every authenticated request. Client-provided fields cannot grant it.

## Use locally

- Existing `local-admin@attentive.test` remains a regular admin, with its existing password unchanged.
- A separate `local-super-admin@attentive.test` was created. Its generated credentials are in the Git-ignored `backend/.env.local-super-admin` file.
- Sign in at http://127.0.0.1:3003/signin. Super Admins see **Admin accounts** in the sidebar and can edit Settings.
- No shared settings password exists. Invitations and access changes require the current Super Admin's own password and reuse the existing lockout policy.

## Invitations and access

Invitations expire after 24 hours. Only their hashes are stored. The recipient chooses a password through `/admin-activation`; account creation and token consumption are atomic. Acceptance always creates a regular admin. Existing users, including client accounts, cannot be silently promoted through an invitation.

Resending rotates the old token, with a one-minute cooldown. Failed email delivery is shown explicitly and can be retried. Tests use fake email senders; no live invitations were sent during verification.

Disabling an admin removes their sessions and outstanding recovery tokens. Each authenticated request also checks disabled state. Re-enabling requires a fresh sign-in. Super Admins cannot disable themselves or another Super Admin through this screen.

Invitations, activations, disabling, enabling and initial Super Admin creation are recorded in History. Existing settings changes remain audited.

## Deployment and migration

Migration `0023_admin_permissions.sql` adds the privilege flag, disabled state and invitation table. It deliberately grants no existing user Super Admin privileges.

Only the local development database on port 5434 was migrated, after a backup at `work/before-admin-permissions-20261219.dump`. No reset, production change or Railway modification was performed. The explicit `cmd/local-super-admin` bootstrap is restricted to local development and preserves existing accounts; it is not a public registration endpoint.

Before a future deployment, designate and explicitly bootstrap the appropriate owner in that environment through an approved secure process. Do not automatically promote all existing administrators.

Branch-specific staff restrictions remain future work; regular admins retain their existing operational branch access. This change does not claim to implement branch-scoped staff roles.

## Verification

- Full `go test ./... -timeout 25m` passed against the isolated local test database.
- Go lint passed with 0 issues. Frontend lint, TypeScript and the 48-page production build passed.
- Targeted tests passed for regular-admin denial, owner password confirmation, invitation acceptance/reuse/expiry/resend, existing-account protection, disabling/re-enabling, session revocation and audit entries.
- Frontend tests passed for settings read-only state, invitation and disable confirmations, activation password matching, and existing sign-in/sign-up forms.
- Browser checks used separate local Super Admin and regular-admin tabs. Settings permissions, server-side denials, the loaded account directory, and 1440px / 768px / 390px layouts passed without browser errors.
- No real invitations were sent during verification. Scheduled jobs remain disabled locally.
