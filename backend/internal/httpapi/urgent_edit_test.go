package httpapi_test

import (
	"testing"
	"time"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestUrgentEditAssignmentCutoffAndSameBooking(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	psych := mondayOnlinePsych(e)
	admin := e.StaffUser("admin", "admin@example.test", "")
	request := makeUrgent(t, e, "edit@example.test", "online", "")
	path := "/api/admin/urgent-requests/" + request.Request.BookingCode
	body := map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}
	var created store.Created
	if status := admin.Do("POST", path+"/book", body, &created); status != 200 {
		t.Fatal(status)
	}
	// Another reservation blocks editing, without changing the original assignment.
	other := makeUrgent(t, e, "otheredit@example.test", "online", "")
	body["start"] = nextMonday9.Add(75 * time.Minute)
	if status := admin.Do("POST", "/api/admin/urgent-requests/"+other.Request.BookingCode+"/book", body, nil); status != 200 {
		t.Fatal(status)
	}
	if status := admin.Do("POST", path+"/edit-assignment", body, nil); status != 409 {
		t.Fatal("conflict", status)
	}
	var d struct{ Request store.UrgentRequest }
	admin.Do("GET", path, nil, &d)
	if !d.Request.Workflow.Start.Equal(nextMonday9) {
		t.Fatal("failed edit changed assignment")
	}
	e.Clock.Set(nextMonday9.Add(-61 * time.Minute))
	body["start"] = nextMonday9.AddDate(0, 0, 7)
	if status := admin.Do("POST", path+"/edit-assignment", body, nil); status != 204 {
		t.Fatal("61 minutes before", status)
	}
	admin.Do("GET", path, nil, &d)
	if d.Request.Workflow.AppointmentID != created.ID || d.Request.BookingCode != created.Code || !d.Request.Workflow.Start.Equal(nextMonday9.AddDate(0, 0, 7)) {
		t.Fatal(d)
	}
	var rows struct{ Bookings []store.BookingView }
	admin.Do("GET", "/api/admin/bookings?from=2026-03-16&to=2026-03-17", nil, &rows)
	if len(rows.Bookings) != 1 || rows.Bookings[0].ID != created.ID {
		t.Fatal(rows)
	}
	e.Clock.Set(nextMonday9.AddDate(0, 0, 7).Add(-time.Hour))
	admin.Login("admin@example.test", "staff password")
	body["start"] = nextMonday9.AddDate(0, 0, 14)
	if status := admin.Do("POST", path+"/edit-assignment", body, nil); status != 409 {
		t.Fatal("one-hour cutoff", status)
	}
	if status := e.Client().Do("POST", path+"/edit-assignment", body, nil); status != 401 {
		t.Fatal(status)
	}
}
