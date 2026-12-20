package httpapi_test

import (
	"sync"
	"testing"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestUrgentSingleConfirmationContactAndLaterLink(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	psych := mondayOnlinePsych(e)
	admin := e.StaffUser("admin", "admin@example.test", "")
	e.SignUpClient("Existing client", "same@example.test", false)
	request := makeUrgent(t, e, "same@example.test", "online", "")
	path := "/api/admin/urgent-requests/" + request.Request.BookingCode
	body := map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}
	if status := e.Client().Do("POST", path+"/book", body, nil); status != 401 {
		t.Fatal(status)
	}
	var created store.Created
	if status := admin.Do("POST", path+"/book", body, &created); status != 200 {
		t.Fatal("single confirmation", status)
	}
	var detail struct{ Request store.UrgentRequest }
	admin.Do("GET", path, nil, &detail)
	if detail.Request.Status != "CONFIRMED" || detail.Request.Workflow.AppointmentID != created.ID || detail.Request.Workflow.ClientID == "" || detail.Request.Workflow.LinkedAt != nil {
		t.Fatal(detail)
	}
	// Existing email does not silently link an authenticated account.
	var hits struct{ Clients []struct{ ID, Name string } }
	admin.Do("GET", "/api/admin/clients?q=same@example.test", nil, &hits)
	target := ""
	for _, c := range hits.Clients {
		if c.Name == "Existing client" {
			target = c.ID
		}
	}
	if target == "" || target == detail.Request.Workflow.ClientID {
		t.Fatal("account linked without verification", hits, detail)
	}
	var again store.Created
	if status := admin.Do("POST", path+"/book", body, &again); status != 200 || again.ID != created.ID {
		t.Fatal("retry duplicated booking", status, again)
	}
	if status := admin.Do("POST", path+"/link-client", map[string]any{"value": target, "verified": true}, nil); status != 204 {
		t.Fatal("later link", status)
	}
	var calendar struct{ Bookings []store.BookingView }
	admin.Do("GET", "/api/admin/bookings?from=2026-03-09&to=2026-03-10", nil, &calendar)
	if len(calendar.Bookings) != 1 || calendar.Bookings[0].ID != created.ID || calendar.Bookings[0].ClientID != target || calendar.Bookings[0].Code != request.Request.BookingCode {
		t.Fatal(calendar)
	}
	loser := makeUrgent(t, e, "other@example.test", "online", "")
	if status := admin.Do("POST", "/api/admin/urgent-requests/"+loser.Request.BookingCode+"/book", body, nil); status != 409 {
		t.Fatal("double booking", status)
	}
	admin.Do("GET", "/api/admin/urgent-requests/"+loser.Request.BookingCode, nil, &detail)
	if detail.Request.Workflow.ClientID != "" || detail.Request.Workflow.AppointmentID != "" {
		t.Fatal("failed booking left contact or booking", detail)
	}
	if status := admin.Do("POST", path+"/readiness", map[string]string{"value": "ready"}, nil); status != 204 {
		t.Fatal("mark ready", status)
	}
	for _, route := range []string{path + "/cancel", "/api/bookings/" + created.ID + "/cancel"} {
		if status := admin.Do("POST", route, map[string]string{}, nil); status != 409 {
			t.Fatalf("ready session cancellation through %s: got %d, want 409", route, status)
		}
	}
	admin.Do("GET", path, nil, &detail)
	if detail.Request.Status != "CONFIRMED" || detail.Request.Workflow.Readiness != "ready" {
		t.Fatal("blocked cancellation changed ready session", detail)
	}

}

func TestUrgentBookingContactRequiresExplicitLink(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	psych := mondayOnlinePsych(e)
	admin := e.StaffUser("admin", "manual-link-admin@example.test", "")
	request := makeUrgent(t, e, "manual-contact@example.test", "online", "")
	path := "/api/admin/urgent-requests/" + request.Request.BookingCode
	var created store.Created
	if status := admin.Do("POST", path+"/book", map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}, &created); status != 200 {
		t.Fatal(status)
	}
	var detail struct {
		Request  store.UrgentRequest
		Activity []map[string]any
	}
	admin.Do("GET", path, nil, &detail)
	contactID := detail.Request.Workflow.ClientID
	if contactID == "" || detail.Request.Workflow.LinkedAt != nil {
		t.Fatal("booking should save a contact without confirming an identity link")
	}
	if status := admin.Do("POST", path+"/guest-client", map[string]bool{"verified": false}, nil); status != 400 {
		t.Fatal("identity verification bypassed", status)
	}
	for range 2 {
		if status := admin.Do("POST", path+"/guest-client", map[string]bool{"verified": true}, nil); status != 200 {
			t.Fatal(status)
		}
	}
	admin.Do("GET", path, nil, &detail)
	if detail.Request.Workflow.ClientID != contactID || detail.Request.Workflow.LinkedAt == nil || detail.Request.Workflow.AppointmentID != created.ID {
		t.Fatal("explicit confirmation must reuse the booking contact and retain the booking")
	}
	links := 0
	for _, event := range detail.Activity {
		if event["action"] == "urgent:link" {
			links++
		}
	}
	if links != 1 {
		t.Fatalf("explicit link recorded %d times", links)
	}
}

func TestUrgentSingleConfirmationConcurrentRetry(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	psych := mondayOnlinePsych(e)
	admin := e.StaffUser("admin", "admin@example.test", "")
	request := makeUrgent(t, e, "retry@example.test", "online", "")
	path := "/api/admin/urgent-requests/" + request.Request.BookingCode + "/book"
	body := map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}
	var wg sync.WaitGroup
	ids := make([]store.Created, 2)
	statuses := make([]int, 2)
	for i := range 2 {
		wg.Add(1)
		go func() { defer wg.Done(); statuses[i] = admin.Do("POST", path, body, &ids[i]) }()
	}
	wg.Wait()
	if statuses[0] != 200 || statuses[1] != 200 || ids[0].ID != ids[1].ID {
		t.Fatal(statuses, ids)
	}
}
