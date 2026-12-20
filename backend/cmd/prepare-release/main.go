// prepare-release runs inside the backend's private deployment environment.
package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"strings"
	"time"

	"careconnect/internal/domain/auth"
	"careconnect/internal/store"
)

func main() {
	if err := run(); err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}
}

func run() error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	s, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return errors.New("release preparation: database unavailable")
	}
	defer s.Close()
	if err = s.Migrate(ctx); err != nil {
		return errors.New("release preparation: migration failed; deployment stopped")
	}
	if os.Getenv("ALLOW_SUPER_ADMIN_BOOTSTRAP") == "yes" {
		address := strings.TrimSpace(os.Getenv("BOOTSTRAP_SUPER_ADMIN_EMAIL"))
		if !auth.ValidEmail(address) {
			return errors.New("release preparation: a valid existing owner email is required")
		}
		if err = s.EnsureReleaseSuperAdmin(ctx, address); err != nil {
			return errors.New("release preparation: designated owner is missing, unverified, disabled or not an admin; deployment stopped")
		}
		slog.Info("Designated existing administrator is ready as Super Admin")
	}
	slog.Info("Release preparation completed")
	return nil
}
