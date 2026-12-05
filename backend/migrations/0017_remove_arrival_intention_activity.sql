-- Arrival intentions stay on urgent_request; check-ins remain in activity history.
DELETE FROM audit_log WHERE action = 'urgent:arrival';
