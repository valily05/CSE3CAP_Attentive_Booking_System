ALTER TABLE urgent_request ADD COLUMN meeting_link text NOT NULL DEFAULT '', ADD COLUMN meeting_link_sent_at timestamptz, ADD COLUMN joined_at timestamptz;
INSERT INTO setting(key,value) VALUES('urgent_wait_warning_minutes',30) ON CONFLICT(key) DO NOTHING;
