package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// AdminAccount contains account metadata without authentication secrets.
type AdminAccount struct {
	ID         string    `json:"id"`
	Email      string    `json:"email"`
	SuperAdmin bool      `json:"superAdmin"`
	Status     string    `json:"status"`
	CreatedAt  time.Time `json:"createdAt"`
}

// AdminAccounts lists active, disabled and invited administrative accounts.
func (s *Store) AdminAccounts(ctx context.Context, now time.Time) ([]AdminAccount, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text,email,is_super_admin,CASE WHEN disabled_at IS NOT NULL THEN 'disabled' ELSE 'active' END,created_at FROM app_user WHERE role='admin' UNION ALL SELECT id::text,email,false,CASE WHEN expires_at<=$1 THEN 'expired' WHEN delivery_failed THEN 'email_failed' ELSE 'invited' END,created_at FROM admin_invitation WHERE used_at IS NULL ORDER BY 5 DESC`, now)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[AdminAccount])
}

// CreateAdminInvitation issues or rotates an invitation without changing an existing account.
func (s *Store) CreateAdminInvitation(ctx context.Context, email, actor string, hash []byte, now time.Time) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(lower($1),0))`, email); err != nil {
			return err
		}
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM app_user WHERE lower(email)=lower($1))`, email).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return ErrEmailTaken
		}
		tag, err := tx.Exec(ctx, `INSERT INTO admin_invitation(email,token_hash,created_by,created_at,expires_at) VALUES($1,$2,$3,$4,$4::timestamptz+interval '24 hours') ON CONFLICT(lower(email)) DO UPDATE SET token_hash=EXCLUDED.token_hash,created_by=EXCLUDED.created_by,created_at=EXCLUDED.created_at,expires_at=EXCLUDED.expires_at,used_at=NULL,delivery_failed=false WHERE admin_invitation.created_at<=$4::timestamptz-interval '1 minute'`, email, hash, actor, now)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotChangeable
		}
		return audit(ctx, tx, actor, "admin:invite", "", map[string]any{"email": email})
	})
}

// AdminInvitationDeliveryFailed records provider failure without storing provider responses.
func (s *Store) AdminInvitationDeliveryFailed(ctx context.Context, hash []byte) error {
	_, err := s.pool.Exec(ctx, `UPDATE admin_invitation SET delivery_failed=true WHERE token_hash=$1`, hash)
	return err
}

// AcceptAdminInvitation consumes the invitation and creates a regular administrator atomically.
func (s *Store) AcceptAdminInvitation(ctx context.Context, tokenHash []byte, passwordHash string, now time.Time) (string, error) {
	var address string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `UPDATE admin_invitation SET used_at=$2 WHERE token_hash=$1 AND used_at IS NULL AND expires_at>$2 RETURNING email`, tokenHash, now).Scan(&address); err != nil {
			return notFound(err)
		}
		var id string
		err := tx.QueryRow(ctx, `INSERT INTO app_user(email,password_hash,role,email_verified_at) VALUES($1,$2,'admin',$3) RETURNING id`, address, passwordHash, now).Scan(&id)
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
			return ErrEmailTaken
		}
		if err != nil {
			return err
		}
		return audit(ctx, tx, id, "admin:activated", "", map[string]any{"email": address})
	})
	return address, err
}

// SetAdminDisabled revokes sessions when a regular administrator is disabled.
func (s *Store) SetAdminDisabled(ctx context.Context, id, actor string, disabled bool, now time.Time) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE app_user SET disabled_at=CASE WHEN $3 THEN $4::timestamptz ELSE NULL END WHERE id::text=$1 AND id::text<>$2 AND role='admin' AND NOT is_super_admin AND (disabled_at IS NOT NULL)<>$3`, id, actor, disabled, now)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotChangeable
		}
		if disabled {
			if _, err := tx.Exec(ctx, `DELETE FROM auth_session WHERE user_id::text=$1`, id); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM email_token WHERE user_id::text=$1`, id); err != nil {
				return err
			}
		}
		action := "admin:enabled"
		if disabled {
			action = "admin:disabled"
		}
		return audit(ctx, tx, actor, action, "", map[string]any{"userId": id})
	})
}

// CreateSuperAdmin is an explicit bootstrap operation, never a public endpoint.
func (s *Store) CreateSuperAdmin(ctx context.Context, email, passwordHash string) (string, error) {
	var id string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `INSERT INTO app_user(email,password_hash,role,email_verified_at,is_super_admin) VALUES($1,$2,'admin',CURRENT_TIMESTAMP,true) RETURNING id`, email, passwordHash).Scan(&id); err != nil {
			return err
		}
		return audit(ctx, tx, id, "admin:bootstrap", "", map[string]any{"email": email})
	})
	return id, err
}
