package httpapi_test

import (
	"context"
	"testing"
	"time"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestAdminPermissionsInvitationAndRevocation(t *testing.T) {
	e := apitest.New(t)
	owner := e.StaffUser("super_admin", "owner@example.test", "")
	regular := e.StaffUser("admin", "staff@example.test", "")
	var profile struct {
		Role       string
		SuperAdmin bool
	}
	if code := owner.Do("GET", "/api/auth/me", nil, &profile); code != 200 || !profile.SuperAdmin || profile.Role != "admin" {
		t.Fatalf("owner profile %d %+v", code, profile)
	}
	var settings map[string]int
	if code := regular.Do("GET", "/api/admin/settings", nil, &settings); code != 200 {
		t.Fatal(code)
	}
	if code := regular.Do("PUT", "/api/admin/settings", settings, nil); code != 403 {
		t.Fatalf("regular setting change=%d", code)
	}
	for _, c := range []*apitest.Client{regular, e.SignUpClient("Client", "client-admin-test@example.test", false)} {
		if code := c.Do("GET", "/api/admin/accounts", nil, nil); code != 403 {
			t.Fatalf("account listing=%d", code)
		}
		if code := c.Do("POST", "/api/admin/accounts/invite", map[string]string{"email": "invited@example.test", "currentPassword": "staff password"}, nil); code != 403 {
			t.Fatalf("unprivileged invite=%d", code)
		}
	}
	if code := e.Client().Do("GET", "/api/admin/accounts", nil, nil); code != 401 {
		t.Fatal(code)
	}
	invitation := map[string]string{"email": "invited@example.test", "currentPassword": "wrong password", "locale": "en"}
	if code := owner.Do("POST", "/api/admin/accounts/invite", invitation, nil); code != 401 {
		t.Fatalf("password reconfirm=%d", code)
	}
	if len(e.Mail.To("invited@example.test")) != 0 {
		t.Fatal("sent with wrong owner password")
	}
	invitation["currentPassword"] = "staff password"
	if code := owner.Do("POST", "/api/admin/accounts/invite", invitation, nil); code != 204 {
		t.Fatalf("invite=%d", code)
	}
	token := e.LastToken("invited@example.test")
	var accepted struct{ Email string }
	if code := e.Client().Do("POST", "/api/auth/admin-activation", map[string]string{"token": token, "password": "new secure password!"}, &accepted); code != 200 || accepted.Email != "invited@example.test" {
		t.Fatalf("activate=%d", code)
	}
	if code := e.Client().Do("POST", "/api/auth/admin-activation", map[string]string{"token": token, "password": "new secure password!"}, nil); code != 404 {
		t.Fatalf("token reuse=%d", code)
	}
	joined := e.Client()
	joined.Login("invited@example.test", "new secure password!")
	if code := joined.Do("GET", "/api/admin/bookings", nil, nil); code != 200 {
		t.Fatalf("daily tools=%d", code)
	}
	if code := joined.Do("PUT", "/api/admin/settings", settings, nil); code != 403 {
		t.Fatalf("invited admin became owner=%d", code)
	}
	user, err := e.Store.UserByEmail(context.Background(), "invited@example.test")
	if err != nil {
		t.Fatal(err)
	}
	if code := owner.Do("POST", "/api/admin/accounts/"+user.ID+"/access", map[string]any{"currentPassword": "staff password", "disabled": true}, nil); code != 204 {
		t.Fatalf("disable=%d", code)
	}
	if code := joined.Do("GET", "/api/auth/me", nil, nil); code != 401 {
		t.Fatalf("session survived disable=%d", code)
	}
	if code := joined.Do("POST", "/api/auth/login", map[string]string{"email": user.Email, "password": "new secure password!"}, nil); code != 401 {
		t.Fatalf("disabled login=%d", code)
	}
	if code := owner.Do("POST", "/api/admin/accounts/"+user.ID+"/access", map[string]any{"currentPassword": "staff password", "disabled": false}, nil); code != 204 {
		t.Fatalf("enable=%d", code)
	}
	joined.Login(user.Email, "new secure password!")
	own, err := e.Store.UserByEmail(context.Background(), "owner@example.test")
	if err != nil {
		t.Fatal(err)
	}
	if code := owner.Do("POST", "/api/admin/accounts/"+own.ID+"/access", map[string]any{"currentPassword": "staff password", "disabled": true}, nil); code != 409 {
		t.Fatalf("owner disabled itself=%d", code)
	}
	invitation["email"] = "client-admin-test@example.test"
	if code := owner.Do("POST", "/api/admin/accounts/invite", invitation, nil); code != 409 {
		t.Fatalf("existing client promoted=%d", code)
	}
	var entries struct{ Entries []store.HistoryEntry }
	owner.Do("GET", "/api/admin/history", nil, &entries)
	found := map[string]bool{}
	for _, r := range entries.Entries {
		found[r.Action] = true
	}
	for _, action := range []string{"admin:invite", "admin:activated", "admin:disabled", "admin:enabled"} {
		if !found[action] {
			t.Fatal("missing audit", action)
		}
	}
}
func TestAdminInvitationExpiryAndResend(t *testing.T) {
	e := apitest.New(t)
	owner := e.StaffUser("super_admin", "owner-expiry@example.test", "")
	body := map[string]string{"email": "expiry-admin@example.test", "currentPassword": "staff password", "locale": "en"}
	if code := owner.Do("POST", "/api/admin/accounts/invite", body, nil); code != 204 {
		t.Fatal(code)
	}
	old := e.LastToken(body["email"])
	if code := owner.Do("POST", "/api/admin/accounts/invite", body, nil); code != 409 {
		t.Fatalf("resend cooldown=%d", code)
	}
	e.Clock.Set(apitest.Start.Add(time.Minute))
	if code := owner.Do("POST", "/api/admin/accounts/invite", body, nil); code != 204 {
		t.Fatal(code)
	}
	newToken := e.LastToken(body["email"])
	if old == newToken {
		t.Fatal("resend reused token")
	}
	if code := e.Client().Do("POST", "/api/auth/admin-activation", map[string]string{"token": old, "password": "safe staff password!"}, nil); code != 404 {
		t.Fatalf("old link=%d", code)
	}
	e.Clock.Set(apitest.Start.Add(25 * time.Hour))
	if code := e.Client().Do("POST", "/api/auth/admin-activation", map[string]string{"token": newToken, "password": "safe staff password!"}, nil); code != 404 {
		t.Fatalf("expired link=%d", code)
	}
}
