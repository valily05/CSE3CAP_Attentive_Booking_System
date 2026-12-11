package main

import (
	"errors"
	"net/url"
	"strings"

	"careconnect/internal/domain/auth"
)

// allowSeed is checked before connecting, migrating, or resetting any database.
func allowSeed(getenv func(string) string) error {
	appEnv := strings.ToLower(strings.TrimSpace(getenv("APP_ENV")))
	railwayEnv := strings.ToLower(strings.TrimSpace(getenv("RAILWAY_ENVIRONMENT_NAME")))
	if appEnv == "production" || appEnv == "prod" || railwayEnv == "production" || railwayEnv == "prod" {
		return errors.New("development seed is forbidden in production")
	}
	if getenv("ALLOW_DEV_SEED") != "yes" {
		return errors.New("development seed requires ALLOW_DEV_SEED=yes")
	}
	if appEnv != "" && appEnv != "development" && appEnv != "test" && appEnv != "staging" {
		return errors.New("development seed requires a recognized non-production APP_ENV")
	}
	if appEnv == "staging" {
		for key, defaultValue := range map[string]string{"SEED_STAFF_PASSWORD": "attentive-staff", "SEED_CLIENT_PASSWORD": "attentive-client"} {
			value := getenv(key)
			if value == defaultValue || !auth.ValidPassword(value) {
				return errors.New("staging seed requires non-default SEED_STAFF_PASSWORD and SEED_CLIENT_PASSWORD")
			}
		}
	}
	raw := getenv("DATABASE_URL")
	if raw != "" {
		u, err := url.Parse(raw)
		if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Hostname() == "" {
			return errors.New("invalid seed database URL")
		}
		host := u.Hostname()
		local := host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "db"
		if !local && appEnv != "staging" {
			return errors.New("remote development seed requires APP_ENV=staging and an isolated staging database")
		}
	}
	return nil
}
