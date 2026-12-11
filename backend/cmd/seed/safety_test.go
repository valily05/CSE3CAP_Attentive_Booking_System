package main

import "testing"

func TestSeedSafety(t *testing.T) {
	for _, tc := range []struct {
		name    string
		env     map[string]string
		allowed bool
	}{
		{"no opt-in", nil, false},
		{"local opt-in", map[string]string{"ALLOW_DEV_SEED": "yes"}, true},
		{"production cannot opt in", map[string]string{"APP_ENV": "production", "ALLOW_DEV_SEED": "yes"}, false},
		{"Railway production cannot be overridden", map[string]string{"APP_ENV": "staging", "RAILWAY_ENVIRONMENT_NAME": "production", "ALLOW_DEV_SEED": "yes"}, false},
		{"remote development denied", map[string]string{"ALLOW_DEV_SEED": "yes", "DATABASE_URL": "postgres://db.example/staging"}, false},
		{"explicit staging", map[string]string{"APP_ENV": "staging", "ALLOW_DEV_SEED": "yes", "DATABASE_URL": "postgres://postgres.railway.internal/staging", "SEED_STAFF_PASSWORD": "staging-staff-secret", "SEED_CLIENT_PASSWORD": "staging-client-secret"}, true},
		{"staging defaults denied", map[string]string{"APP_ENV": "staging", "ALLOW_DEV_SEED": "yes"}, false},
		{"staging still needs opt-in", map[string]string{"APP_ENV": "staging"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := allowSeed(func(k string) string { return tc.env[k] })
			if (err == nil) != tc.allowed {
				t.Fatalf("allowed=%v err=%v", tc.allowed, err)
			}
		})
	}
}
