-- Self-service links are authorized by the email owner's token, not an admin.
ALTER TABLE client_account_link ALTER COLUMN actor_id DROP NOT NULL;
