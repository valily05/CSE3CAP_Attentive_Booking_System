package app

import (
	"context"

	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

// AdminWaitingRequests lists active, unexpired waiting-list preferences for a branch.
func (a *App) AdminWaitingRequests(ctx context.Context, act Actor, location string) ([]store.AdminWaitingRequest, error) {
	if !act.IsAdmin() {
		return nil, ErrForbidden
	}
	if len(location) > 100 {
		return nil, ErrBadRequest
	}
	if err := a.store.ExpireWaiting(ctx, a.clock.Now().In(wib.Zone).Format("2006-01-02"), ""); err != nil {
		return nil, err
	}
	return a.store.AdminWaitingRequests(ctx, location, a.clock.Now().In(wib.Zone).Format("2006-01-02"))
}
