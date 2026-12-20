package store

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"
)

// EnsureReleaseSuperAdmin grants the explicitly designated existing, verified
// administrator its owner tier. It neither creates accounts nor changes passwords.
func (s *Store) EnsureReleaseSuperAdmin(ctx context.Context, address string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id, role string
		var verified, disabled, owner bool
		err := tx.QueryRow(ctx, `SELECT id::text,role,email_verified_at IS NOT NULL,
		 disabled_at IS NOT NULL,is_super_admin FROM app_user
		 WHERE lower(email)=lower($1) FOR UPDATE`, strings.TrimSpace(address)).Scan(&id, &role, &verified, &disabled, &owner)
		if err != nil {
			return notFound(err)
		}
		if role != "admin" || !verified || disabled {
			return ErrNotChangeable
		}
		if owner {
			return nil
		}
		if _, err := tx.Exec(ctx, `UPDATE app_user SET is_super_admin=true WHERE id=$1`, id); err != nil {
			return err
		}
		return audit(ctx, tx, id, "admin:super_admin_granted", "", map[string]any{"userId": id, "source": "release preparation"})
	})
}
