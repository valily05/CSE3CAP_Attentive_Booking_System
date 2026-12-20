-- Administrative privilege is a separate tier; existing admins keep daily tools.
ALTER TABLE app_user ADD COLUMN is_super_admin boolean NOT NULL DEFAULT false;
ALTER TABLE app_user ADD COLUMN disabled_at timestamptz;
ALTER TABLE app_user ADD CONSTRAINT super_admin_is_admin CHECK(NOT is_super_admin OR role='admin');
CREATE TABLE admin_invitation (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL,
 token_hash bytea NOT NULL UNIQUE,
 created_by uuid NOT NULL REFERENCES app_user(id),
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 delivery_failed boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX admin_invitation_email ON admin_invitation(lower(email));
-- Deliberately no automatic promotion: bootstrap one owner explicitly per environment.
