Group 09 fictional test data
As of: 2026-11-25 12:00 WIB

This package follows the Group 09 booking-and-clients scope. Every person and record is invented for software testing. It contains no real client or clinician data, passwords, diagnoses, therapy notes, or session details. No emails or messages were sent.

Contents
- 17 psychologist profiles, with online-only and in-person options
- 3 services: 60-minute adult, 90-minute child and teen, 120-minute family and couple
- 3 locations: Jakarta, BSD (Tangerang), and Malang
- 60 client records
- Working hours, planned time off, and blocked hours
- 221 bookings across 12 past weeks and 2 upcoming weeks, with no overlapping psychologist slots
- Sample reminder and follow-up message-log entries (records only; no message content)
- Group 09 default settings

Privacy and safe-use notes
- Client emails use the reserved .test domain.
- Client phone fields use TEST-ONLY labels and must not be used for calls, SMS, or WhatsApp.
- Client rows have no login account or password. Blank user_id means no linked account.
- Booking status values are Group 09 values only: confirmed, attended, no_show, cancelled. Invoice/payment data belongs to Group 05 and is not included.
- Online bookings have an empty location_id and a chat, voice, or video online_channel. In-person bookings have a location_id and an empty online_channel.
- Times are ISO 8601 with the WIB offset (+07:00). weekly_hours.weekday uses 0=Sunday through 6=Saturday; start_minute and end_minute are minutes after midnight.
- IDs are stable UUIDs and relationship IDs are included in separate join-table CSVs.
- The unavailability file includes one day off and one blocked hour per psychologist. Message log rows contain only message kind and timestamp.
- The four clients eligible for a first 60-day follow-up as of the timestamp above have agreed to check-ins. Other records exercise opt-out, unsubscribe, recent-follow-up, upcoming-booking, or no-session cases.

This is a data export only. It has not been imported into the running database. Review and map it to your database before importing.
