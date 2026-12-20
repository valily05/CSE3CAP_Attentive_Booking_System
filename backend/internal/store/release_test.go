package store_test

import (
	"errors"
	"testing"
	"time"

	"careconnect/internal/store"
)

func TestReleaseOwnerPreparationPreservesAccountsAndIsIdempotent(t *testing.T) {
	s := seed(t, 0).s
	create := func(email, role string, verified bool) string {
		id, err := s.CreateUser(ctx, store.NewUser{Email: email, PasswordHash: "unchanged-test-hash", Role: role, Verified: verified})
		must(t, err)
		return id
	}
	owner := create("owner-release@example.test", "admin", true)
	create("regular-release@example.test", "admin", true)
	create("pending-release@example.test", "admin", false)
	create("client-release@example.test", "client", true)
	disabled := create("disabled-release@example.test", "admin", true)
	must(t, s.SetAdminDisabled(ctx, disabled, owner, true, time.Now()))
	must(t, s.EnsureReleaseSuperAdmin(ctx, " OWNER-RELEASE@example.test "))
	must(t, s.EnsureReleaseSuperAdmin(ctx, "owner-release@example.test"))
	u, err := s.UserByEmail(ctx, "owner-release@example.test")
	must(t, err)
	if !u.SuperAdmin || u.PasswordHash != "unchanged-test-hash" || u.ID != owner {
		t.Fatal("owner preparation changed credentials or did not grant access")
	}
	regular, err := s.UserByEmail(ctx, "regular-release@example.test")
	must(t, err)
	if regular.SuperAdmin {
		t.Fatal("another admin was promoted")
	}
	for _, email := range []string{"pending-release@example.test", "client-release@example.test", "disabled-release@example.test"} {
		if err := s.EnsureReleaseSuperAdmin(ctx, email); !errors.Is(err, store.ErrNotChangeable) {
			t.Fatalf("ineligible account accepted: %v", err)
		}
	}
	if err := s.EnsureReleaseSuperAdmin(ctx, "missing-release@example.test"); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("missing account was not rejected")
	}
	entries, err := s.History(ctx, 20)
	must(t, err)
	grants := 0
	for _, entry := range entries {
		if entry.Action == "admin:super_admin_granted" {
			grants++
		}
	}
	if grants != 1 {
		t.Fatalf("owner grants=%d", grants)
	}
}
