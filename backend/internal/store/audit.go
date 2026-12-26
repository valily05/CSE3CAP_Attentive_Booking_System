package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// change is one before/after pair in a history entry. From is nil when there
// was no earlier value of its own (e.g. the built-in email copy).
type change struct {
	Field string `json:"field"`
	From  any    `json:"from"`
	To    any    `json:"to"`
}

// addChange records a field only when its value really changed.
func addChange[T comparable](list []change, field string, from, to T) []change {
	if from == to {
		return list
	}
	return append(list, change{Field: field, From: from, To: to})
}

// audit appends to the history of changes (G09-9): who did what, when.
func audit(ctx context.Context, tx pgx.Tx, actorID, action, bookingID string, detail map[string]any) error {
	if detail == nil {
		detail = map[string]any{}
	}
	_, err := tx.Exec(ctx, `INSERT INTO audit_log (actor_id, action, booking_id, detail) VALUES (NULLIF($1, '')::uuid, $2, NULLIF($3, '')::uuid, $4)`,
		actorID, action, bookingID, detail)
	if err != nil {
		return fmt.Errorf("audit: %w", err)
	}
	return nil
}

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
