-- Admin client management: archive instead of deleting, and a second kind of
-- client link an admin can issue when they correct someone's email address.
--
-- archived_at is NULL for a live client. Archived clients keep every booking,
-- message and audit row, so nothing is lost and the action is reversible.
ALTER TABLE client ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS client_archived_idx ON client (archived_at);

-- A staff-initiated email correction still has to be confirmed by the client,
-- so it reuses the existing single-use link table with its own purpose.
ALTER TABLE client_account_link DROP CONSTRAINT IF EXISTS client_account_link_purpose_check;

ALTER TABLE client_account_link ADD CONSTRAINT client_account_link_purpose_check
    CHECK (purpose IN ('activate', 'change_email', 'admin_email_change'));
