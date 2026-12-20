-- Delivery metadata only: never store email bodies, recovery tokens or provider errors.
CREATE TABLE email_delivery_status (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL REFERENCES client(id) ON DELETE CASCADE,
 booking_id uuid REFERENCES booking(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('reminder_first','reminder_second','follow_up')),
 status text NOT NULL CHECK(status IN ('pending','sent','failed','skipped')),
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts>0),
 attempted_at timestamptz NOT NULL,
 retry_requested_at timestamptz,
 UNIQUE NULLS NOT DISTINCT(client_id,booking_id,kind)
);
CREATE INDEX email_delivery_recent ON email_delivery_status(attempted_at DESC);
