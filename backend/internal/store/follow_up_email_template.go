package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// FollowUpEmailTemplate is the editable follow-up email copy for one locale.
type FollowUpEmailTemplate struct {
	Locale  string
	Subject string
	Body    string
}

// FollowUpEmailTemplateOverride loads a stored override, or zero values when none.
func (s *Store) FollowUpEmailTemplateOverride(ctx context.Context, locale string) (FollowUpEmailTemplate, error) {
	var t FollowUpEmailTemplate
	err := s.pool.QueryRow(ctx, `SELECT locale, subject, body FROM follow_up_email_template WHERE locale = $1`, locale).Scan(&t.Locale, &t.Subject, &t.Body)
	if errors.Is(err, pgx.ErrNoRows) {
		return FollowUpEmailTemplate{}, nil
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "42P01" {
		return FollowUpEmailTemplate{}, nil
	}
	return t, err
}

// SaveFollowUpEmailTemplate stores follow-up copy and records it in the history.
func (s *Store) SaveFollowUpEmailTemplate(ctx context.Context, t FollowUpEmailTemplate, actorID string) error {
	if t.Locale != "id" && t.Locale != "en" {
		return fmt.Errorf("locale: %w", ErrInvalidSetting)
	}
	if t.Subject == "" || t.Body == "" {
		return fmt.Errorf("empty template: %w", ErrInvalidSetting)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `
		INSERT INTO follow_up_email_template (locale, subject, body) VALUES ($1, $2, $3)
		ON CONFLICT (locale) DO UPDATE SET subject = EXCLUDED.subject, body = EXCLUDED.body`,
		t.Locale, t.Subject, t.Body); err != nil {
		return err
	}
	if err := audit(ctx, tx, actorID, "follow_up_email_template", "", map[string]any{"locale": t.Locale}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
