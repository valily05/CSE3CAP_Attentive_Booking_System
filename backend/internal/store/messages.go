package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"careconnect/internal/domain/booking"
	"careconnect/internal/domain/notify"
)

// ErrAlreadySent means this message was already logged for this booking.
var ErrAlreadySent = errors.New("message already sent")

// Message is one entry in the message log. BookingID is empty for follow-ups.
type Message struct {
	ClientID  string
	BookingID string
	Kind      notify.Kind
	SentAt    time.Time
}

// RecordMessage logs a message. The unique index makes it at-most-once
// per booking and kind, even with two schedulers running.
func (s *Store) RecordMessage(ctx context.Context, m Message) error {
	var sentAt *time.Time
	if !m.SentAt.IsZero() {
		sentAt = &m.SentAt
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO message_log (client_id, booking_id, kind, sent_at) VALUES ($1, NULLIF($2, '')::uuid, $3, COALESCE($4::timestamptz, now()))`,
		m.ClientID, m.BookingID, string(m.Kind), sentAt)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
		return ErrAlreadySent
	}
	if err != nil {
		return fmt.Errorf("record message: %w", err)
	}
	return nil
}

// ReminderCandidates returns confirmed bookings starting in [from, to] (both
// ends included, so a session exactly 24h away is found at the 24h mark)
// with the reminder kinds already sent for each.
func (s *Store) ReminderCandidates(ctx context.Context, from, to time.Time) ([]notify.ReminderCandidate, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT b.id, b.start_at, b.status,
		       COALESCE(array_agg(m.kind) FILTER (WHERE m.kind IS NOT NULL), '{}')
		FROM booking b
		LEFT JOIN message_log m ON m.booking_id = b.id
		WHERE b.status = $3 AND b.start_at >= $1 AND b.start_at <= $2
		GROUP BY b.id
		ORDER BY b.start_at`, from, to, string(booking.Confirmed))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (notify.ReminderCandidate, error) {
		var c notify.ReminderCandidate
		var status string
		var sent []string
		err := r.Scan(&c.BookingID, &c.Start, &status, &sent)
		c.Status = booking.Status(status)
		for _, k := range sent {
			c.Sent = append(c.Sent, notify.Kind(k))
		}
		return c, err
	})
}

// deliverMessage serializes delivery and commits the sent marker only after provider success.
// Provider acceptance followed by an uncertain commit may still require reconciliation.
func (s *Store) deliverMessage(ctx context.Context, m Message, send func() error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, m.ClientID+":"+string(m.Kind)); err != nil {
		return err
	}
	if m.BookingID != "" {
		var confirmed bool
		if err = tx.QueryRow(ctx, `SELECT status='confirmed' FROM booking WHERE id=$1 FOR UPDATE`, m.BookingID).Scan(&confirmed); err != nil {
			return err
		}
		if !confirmed {
			return ErrAlreadySent
		}
	}
	if m.BookingID == "" {
		var allowed bool
		err = tx.QueryRow(ctx, `SELECT agreed_to_messages AND NOT unsubscribed AND NOT EXISTS(SELECT 1 FROM message_log WHERE client_id=c.id AND kind=$2 AND sent_at>$3::timestamptz-make_interval(days=>GREATEST(30,(SELECT value FROM setting WHERE key='follow_up_cooldown_days')))) FROM client c WHERE id=$1 FOR UPDATE`, m.ClientID, string(m.Kind), m.SentAt).Scan(&allowed)
		if err != nil {
			return err
		}
		if !allowed {
			return ErrAlreadySent
		}
	}
	result, err := tx.Exec(ctx, `INSERT INTO message_log(client_id,booking_id,kind,sent_at) VALUES($1,NULLIF($2,'')::uuid,$3,$4) ON CONFLICT DO NOTHING`, m.ClientID, m.BookingID, string(m.Kind), m.SentAt)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrAlreadySent
	}
	if err = send(); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// DeliveredMessage exposes delivery metadata, never email bodies or tokens.
type DeliveredMessage struct {
	ID         string    `json:"id"`
	ClientName string    `json:"clientName"`
	Code       string    `json:"code"`
	Kind       string    `json:"kind"`
	SentAt     time.Time `json:"sentAt"`
	Status     string    `json:"status"`
	Attempts   int       `json:"attempts"`
	CanRetry   bool      `json:"canRetry"`
}

// DeliveredMessages lists the 100 most recent scheduled-email attempts.
func (s *Store) DeliveredMessages(ctx context.Context) ([]DeliveredMessage, error) {
	rows, err := s.pool.Query(ctx, `SELECT id,client_name,code,kind,at,status,attempts FROM (
	 SELECT d.id::text,c.name client_name,COALESCE(b.code,'') code,d.kind,d.attempted_at at,d.status,d.attempts FROM email_delivery_status d JOIN client c ON c.id=d.client_id LEFT JOIN booking b ON b.id=d.booking_id
	 UNION ALL SELECT 'legacy-'||m.id::text,c.name,COALESCE(b.code,''),m.kind,m.sent_at,'sent',1 FROM message_log m JOIN client c ON c.id=m.client_id LEFT JOIN booking b ON b.id=m.booking_id WHERE NOT EXISTS(SELECT 1 FROM email_delivery_status d WHERE d.client_id=m.client_id AND d.booking_id IS NOT DISTINCT FROM m.booking_id AND d.kind=m.kind)
	) entries ORDER BY at DESC,id DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (DeliveredMessage, error) {
		var v DeliveredMessage
		err := r.Scan(&v.ID, &v.ClientName, &v.Code, &v.Kind, &v.SentAt, &v.Status, &v.Attempts)
		return v, err
	})
}
