package httpapi_test

import (
	"context"
	"net/http"
	"regexp"
	"testing"
	"time"

	"careconnect/internal/app"
	"careconnect/internal/httpapi/apitest"
)

func TestAdminAvailabilitySameDayAndRoleBoundary(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	p := mondayOnlinePsych(e)
	admin := e.StaffUser("admin", "slots-admin@example.test", "")
	path := "/api/admin/psychologists/" + p + "/slots?service=adult-60&from=2026-03-02&days=1&mode=online"
	var result slotsResponse
	if status := admin.Do("GET", path, nil, &result); status != 200 || len(result.Days) == 0 || len(result.Days[0].Slots) == 0 {
		t.Fatalf("admin same-day availability status=%d", status)
	}
	if status := e.Client().Do("GET", path, nil, nil); status != 401 {
		t.Fatalf("anonymous admin availability=%d", status)
	}
	client := e.SignUpClient("Client Test", "availability-client@example.test", false)
	if status := client.Do("GET", path, nil, nil); status != 403 {
		t.Fatalf("client admin availability=%d", status)
	}
	var public slotsResponse
	if status := client.Do("GET", "/api/psychologists/"+p+"/slots?service=adult-60&from=2026-03-02&days=1&mode=online", nil, &public); status != 200 {
		t.Fatal(status)
	}
	if len(public.Days[0].Slots) != 0 {
		t.Fatal("client lead time was weakened")
	}
}

func TestWalkInActivationPreservesBookingAndSetsOwnPassword(t *testing.T) {
	w := bookedMonday(t, nextMonday9)
	e := w.e
	admin := e.StaffUser("admin", "invite-admin@example.test", "")
	var client struct{ ID string }
	if status := admin.Do("POST", "/api/admin/clients", map[string]string{"name": "Walkin Test", "email": "walkin-activation@example.test", "phone": "081234567890"}, &client); status != 201 {
		t.Fatal(status)
	}
	body := bookingBody(w.psych, nextMonday9.Add(2*time.Hour))
	body["clientId"] = client.ID
	if status := admin.Do("POST", "/api/bookings", body, nil); status != 201 {
		t.Fatal(status)
	}
	path := "/api/admin/clients/" + client.ID + "/activation"
	if status := admin.Do("POST", path, map[string]bool{"consent": false}, nil); status != 400 {
		t.Fatalf("no consent=%d", status)
	}
	if status := admin.Do("POST", path, map[string]bool{"consent": true}, nil); status != 204 {
		t.Fatalf("invite=%d", status)
	}
	messages := e.Mail.To("walkin-activation@example.test")
	token := regexp.MustCompile(`/client-activation#([A-Za-z0-9_-]{43})`).FindStringSubmatch(messages[len(messages)-1].Text)
	if len(token) != 2 {
		t.Fatal("missing activation link")
	}
	anonymous := e.Client()
	if status := anonymous.Do("POST", "/api/client-access/redeem", map[string]string{"token": token[1], "password": "my chosen password!"}, nil); status != 204 {
		t.Fatal(status)
	}
	anonymous.Login("walkin-activation@example.test", "my chosen password!")
	var bookings struct{ Bookings []struct{ ID string } }
	if status := anonymous.Do("GET", "/api/me/bookings", nil, &bookings); status != 200 || len(bookings.Bookings) != 1 {
		t.Fatalf("original booking missing after activation: %d", status)
	}
	if status := e.Client().Do("POST", "/api/client-access/redeem", map[string]string{"token": token[1], "password": "another password!"}, nil); status != 404 {
		t.Fatal("activation replay accepted")
	}
}

func TestKnowledgeLatestPsychologistSessionPossessive(t *testing.T) {
	w := bookedMonday(t, nextMonday9)
	w.e.Clock.Set(nextMonday9.Add(2 * time.Hour))
	admin := w.e.StaffUser("admin", "latest-admin@example.test", "")
	for _, question := range []string{"when is Ayu's latest session?", "when is Ayus latest session?"} {
		var answer app.KnowledgeAnswer
		if status := admin.Do("POST", "/api/admin/knowledge/ask", map[string]string{"question": question}, &answer); status != http.StatusOK {
			t.Fatal(status)
		}
		if answer.Lookup == nil || answer.Lookup.Schedule == nil || answer.Lookup.Schedule.Psychologist == nil || len(answer.Lookup.Schedule.Bookings) != 1 {
			t.Fatal("latest psychologist session not resolved")
		}
	}
}
func TestWalkInSelfSignupActivatesOriginalRecord(t *testing.T) {
	e := apitest.New(t)
	admin := e.StaffUser("admin", "self-invite-admin@example.test", "")
	var original struct{ ID string }
	if status := admin.Do("POST", "/api/admin/clients", map[string]string{"name": "Original walk-in", "email": "self-activation@example.test", "phone": "081234567890"}, &original); status != 201 {
		t.Fatal(status)
	}
	body := map[string]any{"name": "New signup name", "email": "self-activation@example.test", "phone": "081234567890", "password": "signup password!", "country": "ID", "city": "Jakarta", "timeZone": "Asia/Jakarta", "agreedPrivacy": true}
	if status := e.Client().Do("POST", "/api/auth/signup", body, nil); status != 201 {
		t.Fatalf("walk-in signup=%d", status)
	}
	messages := e.Mail.To("self-activation@example.test")
	token := regexp.MustCompile(`/client-activation#([A-Za-z0-9_-]{43})`).FindStringSubmatch(messages[len(messages)-1].Text)
	if len(token) != 2 {
		t.Fatal("activation email missing")
	}
	if status := e.Client().Do("POST", "/api/client-access/redeem", map[string]string{"token": token[1], "password": "chosen owner password!"}, nil); status != 204 {
		t.Fatal(status)
	}
	record, err := e.Store.ClientByID(context.Background(), original.ID)
	if err != nil || !record.HasAccount || record.Name != "Original walk-in" {
		t.Fatal("walk-in record replaced or not activated")
	}
	client := e.Client()
	client.Login("self-activation@example.test", "chosen owner password!")
	var profile struct {
		Role       string
		SuperAdmin bool
	}
	if status := client.Do("GET", "/api/auth/me", nil, &profile); status != 200 || profile.Role != "client" || profile.SuperAdmin {
		t.Fatalf("self-activation did not produce client-only access: status=%d role=%s", status, profile.Role)
	}
	if status := client.Do("GET", "/api/admin/accounts", nil, nil); status != 403 {
		t.Fatalf("activated client accessed admin accounts: %d", status)
	}
}
func TestScheduledEmailHistoryIsAdminOnly(t *testing.T) {
	e := apitest.New(t)
	if status := e.Client().Do("GET", "/api/admin/messages", nil, nil); status != 401 {
		t.Fatal(status)
	}
	client := e.SignUpClient("History client", "message-history-client@example.test", false)
	if status := client.Do("GET", "/api/admin/messages", nil, nil); status != 403 {
		t.Fatal(status)
	}
	admin := e.StaffUser("admin", "message-log-admin@example.test", "")
	var result struct{ Messages []struct{ Kind string } }
	if status := admin.Do("GET", "/api/admin/messages", nil, &result); status != 200 || len(result.Messages) != 0 {
		t.Fatal(status)
	}
}
func TestAdminDuplicateClientEmailIsConflict(t *testing.T) {
	e := apitest.New(t)
	admin := e.StaffUser("admin", "duplicate-admin@example.test", "")
	body := map[string]string{"name": "Client Test", "email": "Duplicate@Example.Test", "phone": "081234567890"}
	if status := admin.Do("POST", "/api/admin/clients", body, nil); status != 201 {
		t.Fatal(status)
	}
	body["email"] = " duplicate@example.test "
	var result apitest.ErrorBody
	if status := admin.Do("POST", "/api/admin/clients", body, &result); status != 409 || result.Error != "client_exists" {
		t.Fatalf("duplicate status=%d code=%s", status, result.Error)
	}
	body["email"] = "another-client@example.test"
	if status := admin.Do("POST", "/api/admin/clients", body, nil); status != 201 {
		t.Fatal("different emails must allow clients with the same name/phone")
	}
}
