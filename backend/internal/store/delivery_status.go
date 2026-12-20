package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// DeliverMessage records status before taking the existing delivery locks.
// An uncertain provider-accepted send stays pending and cannot be blindly retried.
func (s *Store) DeliverMessage(ctx context.Context, m Message, send func() error) error {
	var id string
	err := s.pool.QueryRow(ctx, `INSERT INTO email_delivery_status(client_id,booking_id,kind,status,attempted_at) VALUES($1,NULLIF($2,'')::uuid,$3,'pending',$4)
 ON CONFLICT(client_id,booking_id,kind) DO UPDATE SET status='pending',attempted_at=EXCLUDED.attempted_at,attempts=CASE WHEN email_delivery_status.attempted_at<EXCLUDED.attempted_at-interval '24 hours' THEN 1 ELSE email_delivery_status.attempts+1 END
 WHERE email_delivery_status.status<>'pending' RETURNING id`, m.ClientID, m.BookingID, string(m.Kind), m.SentAt).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrAlreadySent
	}
	if err != nil {
		return err
	}
	attempted, accepted := false, false
	err = s.deliverMessage(ctx, m, func() error { attempted = true; sendErr := send(); accepted = sendErr == nil; return sendErr })
	state := "failed"
	switch {
	case err == nil:
		state = "sent"
	case accepted:
		state = "pending"
	case !attempted && errors.Is(err, ErrAlreadySent):
		var sent bool
		if checkErr := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM message_log WHERE client_id=$1 AND booking_id IS NOT DISTINCT FROM NULLIF($2,'')::uuid AND kind=$3)`, m.ClientID, m.BookingID, string(m.Kind)).Scan(&sent); checkErr != nil {
			return errors.Join(err, checkErr)
		}
		if sent {
			state = "sent"
		} else {
			state = "skipped"
		}
	}
	finalCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	_, statusErr := s.pool.Exec(finalCtx, `UPDATE email_delivery_status SET status=$2 WHERE id=$1`, id, state)
	return errors.Join(err, statusErr)
}

// DeliveryMessage reads metadata; retry recipients and content use current records.
func (s *Store) DeliveryMessage(ctx context.Context, id string) (Message, error) {
	var m Message
	err := s.pool.QueryRow(ctx, `SELECT client_id::text,COALESCE(booking_id::text,''),kind,attempted_at FROM email_delivery_status WHERE id::text=$1 AND status='failed'`, id).Scan(&m.ClientID, &m.BookingID, &m.Kind, &m.SentAt)
	return m, notFound(err)
}

// ClaimDeliveryRetry limits manual retries and records the initiating admin.
func (s *Store) ClaimDeliveryRetry(ctx context.Context, id, actor string, now time.Time) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE email_delivery_status SET retry_requested_at=$2 WHERE id::text=$1 AND status='failed' AND (attempts<3 OR attempted_at<$2::timestamptz-interval '24 hours') AND attempted_at<=$2::timestamptz-interval '1 minute' AND (retry_requested_at IS NULL OR retry_requested_at<=$2::timestamptz-interval '1 minute')`, id, now)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotChangeable
		}
		return audit(ctx, tx, actor, "email:retry", "", map[string]any{"deliveryId": id})
	})
}
