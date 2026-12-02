package store

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"time"
)

// EditUrgentBooking keeps the original appointment and contact, and updates its
// urgent assignment atomically. The cutoff is checked again under the row lock.
func (s *Store) EditUrgentBooking(ctx context.Context, code, bookingID string, b NewBooking, now time.Time) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var start time.Time
		var status string
		if err := tx.QueryRow(ctx, "SELECT start_at,status FROM booking WHERE id=$1 FOR UPDATE", bookingID).Scan(&start, &status); err != nil {
			return notFound(err)
		}
		if status != "confirmed" || !now.Before(start.Add(-time.Hour)) {
			return ErrNotChangeable
		}
		var appointment, requestStatus, id string
		if err := tx.QueryRow(ctx, "SELECT id,COALESCE(appointment_id::text,''),status FROM urgent_request WHERE booking_code=$1 FOR UPDATE", code).Scan(&id, &appointment, &requestStatus); err != nil {
			return notFound(err)
		}
		if appointment != bookingID || requestStatus == "CANCELLED" || requestStatus == "COMPLETED" {
			return ErrNotChangeable
		}
		if _, err := tx.Exec(ctx, `UPDATE booking SET psychologist_id=$2,service_id=$3,online_channel=NULLIF($4,''),start_at=$5,end_at=$6,blocked_until=$7,updated_at=CURRENT_TIMESTAMP WHERE id=$1`, appointment, b.PsychologistID, b.ServiceID, b.OnlineChannel, b.Start, b.End, b.End.Add(b.Break)); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE urgent_request SET assigned_psychologist_id=$2,assigned_service_id=$3,assigned_channel=NULLIF($4,''),proposed_start=$5,assigned_at=CURRENT_TIMESTAMP,assigned_by_admin_id=$6,proposed_slot_response=NULL,proposed_response_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=$1`, id, b.PsychologistID, b.ServiceID, b.OnlineChannel, b.Start, b.CreatedBy); err != nil {
			return err
		}
		return audit(ctx, tx, b.CreatedBy, "urgent:assignment-updated", appointment, map[string]any{"urgentCode": code, "from": start, "to": b.Start, "psychologistId": b.PsychologistID, "serviceId": b.ServiceID})
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgExclusionViolation {
		return ErrSlotTaken
	}
	return err
}
