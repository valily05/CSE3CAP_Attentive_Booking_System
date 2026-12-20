# Staff access plan

Super Admin and regular Admin account management is now implemented locally; see `ADMIN-ROLES-LOCAL.md`. Branch-scoped staff roles remain planned. Regular admins retain their existing daily operational access, while global settings and account provisioning require Super Admin permission.

## Roles and scope

| Capability | Super Admin | Branch staff | Psychologist | Client |
| --- | --- | --- | --- | --- |
| Manage staff and permission assignments | Yes | No | No | No |
| View and manage appointments | All assigned branches | Assigned branch only | Own schedule | Own bookings |
| View client contact details | Operational need | Operational need within assigned work | Assigned clients where necessary | Own details |
| Book, reschedule and cancel | Yes, audited | Assigned branch, audited | Existing own-session permissions | Existing policy cutoffs |
| Send account activation or reset | With consent; never see passwords | With consent; never see passwords | No | Own account |
| Edit reminder settings or knowledge sources | Yes | Explicit separate permission | No | No |
| Export reports or view audit logs | Explicit admin access | Separate permission, scoped | Own permitted reports | Own history |

Clients remain global records; a branch belongs to a session, not to a client. Online sessions follow the psychologist's assigned branch. Staff must not get unrestricted client-directory access merely because they work at a branch.

## Requirements before enabling staff accounts

- Invite-only creation, verified email and a password chosen by the staff member.
- Explicit role and branch assignment; deny access unless permission is granted.
- Enforce scope in backend queries and every mutation, export and assistant lookup, not only the menu.
- Audit account creation, permission changes, booking changes and delivery retries.
- Disable/revoke access promptly, invalidate sessions and prevent self-promotion.
- Keep clinical notes, API keys, passwords and authentication tokens outside operational search and AI requests.
- Test cross-branch access, direct API calls, disabled accounts and export restrictions.
- Have the team approve the matrix before implementation. This document does not add staff roles or grant access.
