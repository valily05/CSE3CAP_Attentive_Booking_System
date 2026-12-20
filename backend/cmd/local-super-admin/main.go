// Local development bootstrap only. Never accepts a remote database.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/url"
	"os"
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
	database, err := url.Parse(os.Getenv("DATABASE_URL"))
	if err != nil || (database.Hostname() != "localhost" && database.Hostname() != "127.0.0.1") || database.Port() != "5434" || database.Path != "/careconnect" || os.Getenv("APP_ENV") != "development" {
		return errors.New("local development database required")
	}
	email, password := os.Getenv("LOCAL_SUPER_ADMIN_EMAIL"), os.Getenv("LOCAL_SUPER_ADMIN_PASSWORD")
	if !auth.ValidEmail(email) || len(password) < 24 {
		return errors.New("local bootstrap credentials required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	s, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return errors.New("local database unavailable")
	}
	defer s.Close()
	if err = s.Migrate(ctx); err != nil {
		return errors.New("local migration failed")
	}
	if _, err = s.UserByEmail(ctx, email); err == nil {
		slog.Info("Existing account preserved; no account changed")
		return nil
	} else if !errors.Is(err, store.ErrNotFound) {
		return errors.New("local account lookup failed")
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return errors.New("password preparation failed")
	}
	if _, err = s.CreateSuperAdmin(ctx, email, hash); err != nil {
		return errors.New("local Super Admin creation failed")
	}
	slog.Info("Local Super Admin created; credentials remain in the private file")
	return nil
}
