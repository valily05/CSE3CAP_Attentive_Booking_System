-- Admin-editable follow-up check-in email copy (per locale).
CREATE TABLE IF NOT EXISTS follow_up_email_template (
    locale  text PRIMARY KEY CHECK (locale IN ('id', 'en')),
    subject text NOT NULL,
    body    text NOT NULL
);
