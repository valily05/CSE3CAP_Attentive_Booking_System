package store_test

import (
	"testing"
	"time"

	"careconnect/internal/store"
)

func TestSettingsSaveRecordsAdminAndTimeInHistory(t *testing.T) {
	s := seed(t, 0).s
	uid, err := s.CreateUser(ctx, store.NewUser{Email: "settings-admin@example.test", PasswordHash: "test-only", Role: "admin", Verified: true})
	must(t, err)
	st, err := s.Settings(ctx)
	must(t, err)
	st.Break = 20 * time.Minute
	must(t, s.UpdateSettings(ctx, st, uid))
	history, err := s.History(ctx, 10)
	must(t, err)
	for _, entry := range history {
		if entry.Action == "settings" {
			if entry.Actor != "settings-admin@example.test" || entry.At.IsZero() {
				t.Fatalf("missing admin/time: %+v", entry)
			}
			return
		}
	}
	t.Fatal("settings save not recorded")
}
