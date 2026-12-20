package store

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"
)

// LinkUrgentSelf associates a request with its authenticated, verified email owner.
// A mismatched email remains a guest request; existing identity links are never replaced.
func (s *Store) LinkUrgentSelf(ctx context.Context, code, clientID, userID string) (UrgentRequest, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id, address, current, appointment, status string
		var linked bool
		if err := tx.QueryRow(ctx, `SELECT id,email,COALESCE(client_id::text,''),COALESCE(appointment_id::text,''),status,linked_at IS NOT NULL FROM urgent_request WHERE booking_code=$1 FOR UPDATE`, code).Scan(&id, &address, &current, &appointment, &status, &linked); err != nil {
			return notFound(err)
		}
		var accountEmail string
		if err := tx.QueryRow(ctx, `SELECT u.email FROM app_user u JOIN client c ON c.user_id=u.id WHERE c.id=$1 AND u.id=$2 AND u.role='client' AND u.email_verified_at IS NOT NULL AND u.disabled_at IS NULL`, clientID, userID).Scan(&accountEmail); err != nil {
			return notFound(err)
		}
		if !strings.EqualFold(strings.TrimSpace(address), strings.TrimSpace(accountEmail)) {
			return nil
		}
		if current == clientID && linked {
			return nil
		}
		if current != "" || appointment != "" || (status != "PENDING" && status != "CONTACTED") {
			return ErrNotChangeable
		}
		if _, err := tx.Exec(ctx, `UPDATE urgent_request SET client_id=$2,linked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=$1`, id, clientID); err != nil {
			return err
		}
		return audit(ctx, tx, userID, "urgent:self-link", "", map[string]any{"urgentCode": code, "clientId": clientID})
	})
	if err != nil {
		return UrgentRequest{}, err
	}
	return s.UrgentByCode(ctx, code)
}
