package app

import (
	"context"
	"time"

	"careconnect/internal/store"
)

// AdminAttention summarizes urgent requests and sessions requiring staff attention.
func (a *App) AdminAttention(ctx context.Context, act Actor, location string) (store.AdminAttention, error) {
	if !act.IsAdmin() {
		return store.AdminAttention{}, ErrForbidden
	}
	if len(location) > 100 {
		return store.AdminAttention{}, ErrBadRequest
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return store.AdminAttention{}, err
	}
	return a.store.AdminAttention(ctx, location, a.clock.Now(), int(settings.UrgentWaitWarning/time.Minute))
}
