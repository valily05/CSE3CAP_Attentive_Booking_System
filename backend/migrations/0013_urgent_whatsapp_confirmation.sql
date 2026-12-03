ALTER TABLE urgent_request
 ADD COLUMN customer_whatsapp_received_at timestamptz,
 ADD COLUMN proposed_slot_response text CHECK(proposed_slot_response IN ('yes','no')),
 ADD COLUMN proposed_response_at timestamptz;

COMMENT ON COLUMN urgent_request.customer_whatsapp_received_at IS 'Admin-recorded timestamp confirming the customer initiated contact on WhatsApp.';
COMMENT ON COLUMN urgent_request.proposed_slot_response IS 'Customer response recorded by staff after a proposed urgent slot is sent by WhatsApp.';
