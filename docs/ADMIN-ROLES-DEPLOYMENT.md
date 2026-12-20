# Private release preparation for admin permissions

The backend image now includes `/app/prepare-release`. Configure this as the Railway backend pre-deploy command so migrations and owner readiness are checked before the new API starts. The ordinary API startup also retains its existing idempotent migration procedure.

For the first permissions release only:

1. Identify the existing deployed owner account; verify it is an active, email-verified administrator. Do not copy local test accounts or invite records to the deployed database.
2. Set `ALLOW_SUPER_ADMIN_BOOTSTRAP=yes` and `BOOTSTRAP_SUPER_ADMIN_EMAIL` to that existing owner's email in the backend environment. No password or API key is needed by this command.
3. Deploy the reviewed backend image. `/app/prepare-release` applies additive migrations and grants that account Super Admin access transactionally, recording the grant in History. It refuses missing, disabled, unverified or non-admin accounts and stops deployment on failure. Re-running with an already prepared owner is a no-op.
4. Verify the existing owner's password still works and `superAdmin` is true. Regular admins must remain false and receive HTTP 403 for settings mutations and account management.
5. Set `ALLOW_SUPER_ADMIN_BOOTSTRAP=no` and clear `BOOTSTRAP_SUPER_ADMIN_EMAIL` after verification. Keep `/app/prepare-release` configured for future migration checks.

The command creates no accounts, changes no passwords, and performs no seed/reset. It is invoked privately by deployment configuration, not by a public HTTP endpoint. PostgreSQL public networking is not required.

Railway managed manual backups require Pro. This release procedure is not a backup, and it must not be described as one. The additive migrations preserve existing business records; a managed or independently verified private backup remains recommended before production schema changes. No paid plan upgrade or new backup infrastructure is configured automatically.
