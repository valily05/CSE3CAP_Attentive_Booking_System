package app

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"time"

	"careconnect/internal/domain/auth"
	"careconnect/internal/email"
	"careconnect/internal/store"
)

// AdminAccounts lists administrator metadata for the Super Admin.
func (a *App) AdminAccounts(ctx context.Context, actor Actor) ([]store.AdminAccount, error) {
	if !actor.IsSuperAdmin() {
		return nil, ErrForbidden
	}
	return a.store.AdminAccounts(ctx, a.clock.Now())
}

// Reconfirm sensitive account operations with the owner's own password and existing lockout policy.
func (a *App) confirmSuperAdmin(ctx context.Context, actor Actor, password string) error {
	if !actor.IsSuperAdmin() {
		return ErrForbidden
	}
	user, err := a.store.UserByID(ctx, actor.UserID)
	if err != nil {
		return err
	}
	if !user.SuperAdmin || user.Disabled {
		return ErrForbidden
	}
	now := a.clock.Now()
	if user.Attempts.Locked(now) {
		return ErrLocked
	}
	if !auth.CheckPassword(user.PasswordHash, password) {
		if err := a.store.SaveAttempts(ctx, user.ID, user.Attempts.Failed(now)); err != nil {
			return err
		}
		return ErrBadCredentials
	}
	return a.store.SaveAttempts(ctx, user.ID, user.Attempts.Succeeded())
}

// InviteAdmin sends a single-use invitation after owner password confirmation.
func (a *App) InviteAdmin(ctx context.Context, actor Actor, address, password, locale string) error {
	if err := a.confirmSuperAdmin(ctx, actor, password); err != nil {
		return err
	}
	address = strings.ToLower(strings.TrimSpace(address))
	if !auth.ValidEmail(address) {
		return auth.ErrInvalidEmail
	}
	raw, hash, err := newToken()
	if err != nil {
		return err
	}
	if err = a.store.CreateAdminInvitation(ctx, address, actor.UserID, hash, a.clock.Now()); err != nil {
		return err
	}
	msg := email.Render(normalizeEmailLocale(locale), email.AdminInvitation, email.Data{Link: a.base + "/admin-activation?token=" + url.QueryEscape(raw)}, email.Override{})
	msg.To = address
	if err = a.mail.Send(ctx, msg); err != nil {
		markCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		markErr := a.store.AdminInvitationDeliveryFailed(markCtx, hash)
		return errors.Join(ErrEmailDelivery, markErr)
	}
	return nil
}

// AcceptAdminInvitation creates a regular admin when the recipient accepts.
func (a *App) AcceptAdminInvitation(ctx context.Context, token, password string) (string, error) {
	if len(token) != 43 {
		return "", ErrBadRequest
	}
	if !auth.ValidPassword(password) {
		return "", auth.ErrWeakPassword
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return "", err
	}
	return a.store.AcceptAdminInvitation(ctx, HashToken(token), hash, a.clock.Now())
}

// SetAdminDisabled changes regular-admin access after owner password confirmation.
func (a *App) SetAdminDisabled(ctx context.Context, actor Actor, id, password string, disabled bool) error {
	if err := a.confirmSuperAdmin(ctx, actor, password); err != nil {
		return err
	}
	if !isUUID(id) {
		return ErrBadRequest
	}
	return a.store.SetAdminDisabled(ctx, id, actor.UserID, disabled, a.clock.Now())
}
