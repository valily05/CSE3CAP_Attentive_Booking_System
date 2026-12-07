package httpapi_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"careconnect/internal/app"
	"careconnect/internal/domain/schedule"
	"careconnect/internal/domain/wib"
	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestUrgentAvailability_EarliestFiltersAndBookingRules(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	admin := e.StaffUser("admin", "availability-admin@example.test", "")
	alpha := e.SeedPsychologist(store.NewPsychologist{Name: "Alpha", SessionTypes: []string{"video"}, ServiceIDs: []string{"adult-60"}})
	beta := e.SeedPsychologist(store.NewPsychologist{Name: "Beta", SessionTypes: []string{"video", "voice"}, ServiceIDs: []string{"adult-60", "child-90"}})
	onsite := e.SeedPsychologist(store.NewPsychologist{Name: "Onsite only", SessionTypes: []string{"in_person"}, LocationIDs: []string{"jakarta"}, ServiceIDs: []string{"adult-60"}})
	for _, p := range []struct {
		id       string
		start    int
		mode     schedule.Mode
		location string
	}{{alpha, 10, schedule.Online, ""}, {beta, 9, schedule.Online, ""}, {onsite, 9, schedule.InPerson, "jakarta"}} {
		if err := e.Store.SetWeeklyHours(context.Background(), "", p.id, []schedule.WeeklyHours{{Weekday: time.Tuesday, Start: schedule.HM(p.start, 0), End: schedule.HM(14, 0), Mode: p.mode, LocationID: p.location}}); err != nil {
			t.Fatal(err)
		}
	}
	request := makeUrgent(t, e, "availability@example.test", "online", "")
	path := "/api/admin/urgent-availability/" + request.Request.BookingCode + "?from=2026-03-02"
	read := func(query string) []app.UrgentOpenSlot {
		t.Helper()
		var result struct{ Slots []app.UrgentOpenSlot }
		if status := admin.Do("GET", path+query, nil, &result); status != 200 {
			t.Fatalf("availability %d", status)
		}
		return result.Slots
	}
	rows := read("")
	if len(rows) == 0 || rows[0].PsychologistID != beta {
		t.Fatalf("not earliest: %+v", rows)
	}
	seen := map[string]bool{}
	for i, row := range rows {
		if row.PsychologistID == onsite || row.Start.Before(e.Clock.Now().Add(24*time.Hour)) {
			t.Fatalf("wrong mode or lead time: %+v", row)
		}
		if i > 0 && row.Start.Before(rows[i-1].Start) {
			t.Fatal("not chronological")
		}
		key := row.PsychologistID + row.ServiceID + row.Start.String()
		if seen[key] {
			t.Fatal("duplicate slot")
		}
		seen[key] = true
	}
	for _, row := range read("&psychologist=" + beta + "&service=child-90") {
		if row.PsychologistID != beta || row.ServiceID != "child-90" || row.End.Sub(row.Start) != 90*time.Minute {
			t.Fatalf("filters %+v", row)
		}
	}
	var client struct{ ID string }
	admin.Do("POST", "/api/admin/clients", map[string]string{"name": "Calendar Client", "phone": "081234567890", "email": "calendar-client@example.test"}, &client)
	first := time.Date(2026, 3, 3, 9, 0, 0, 0, wib.Zone)
	if status := admin.Do("POST", "/api/bookings", map[string]any{"clientId": client.ID, "psychologistId": beta, "serviceId": "adult-60", "mode": "online", "onlineChannel": "video", "start": first}, nil); status != 201 {
		t.Fatal(status)
	}
	for _, row := range read("") {
		if row.PsychologistID == beta && row.Start.Before(first.Add(75*time.Minute)) {
			t.Fatalf("booked or break offered: %+v", row)
		}
	}
	if err := e.Store.AddUnavailability(context.Background(), "", store.Unavailability{PsychologistID: alpha, Kind: "block", Start: first.Add(time.Hour), End: first.Add(5 * time.Hour), Label: "Unavailable"}); err != nil {
		t.Fatal(err)
	}
	for _, row := range read("") {
		if row.PsychologistID == alpha {
			t.Fatalf("time off offered %+v", row)
		}
	}
	site := makeUrgent(t, e, "onsite-availability@example.test", "onsite", "")
	var result struct{ Slots []app.UrgentOpenSlot }
	if status := admin.Do("GET", "/api/admin/urgent-availability/"+site.Request.BookingCode+"?from=2026-03-02", nil, &result); status != 200 || len(result.Slots) == 0 {
		t.Fatalf("onsite %d %+v", status, result)
	}
	for _, row := range result.Slots {
		if row.PsychologistID != onsite {
			t.Fatal("onsite includes wrong psychologist")
		}
	}
	if status := e.Client().Do("GET", path, nil, nil); status != 401 {
		t.Fatal(status)
	}
	clientAccount := e.SignUpClient("Blocked Client", "blocked-availability@example.test", false)
	if status := clientAccount.Do("GET", path, nil, nil); status != 403 {
		t.Fatal(status)
	}
	if status := admin.Do("GET", strings.Replace(path, "2026-03-02", "2026-03-01", 1), nil, nil); status != 400 {
		t.Fatal(status)
	}
}
