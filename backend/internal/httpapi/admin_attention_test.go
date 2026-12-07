package httpapi_test

import (
	"context"
	"testing"
	"time"

	"careconnect/internal/domain/schedule"
	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestAdminAttention_WaitingThresholdBranchAndResolvedWork(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	admin := e.StaffUser("admin", "attention@example.test", "")
	pending := makeUrgent(t, e, "waiting@example.test", "onsite", "")
	now := pending.Request.Workflow.SubmittedAt.Add(31 * time.Minute)
	out, err := e.Store.AdminAttention(context.Background(), "", now, 30)
	if err != nil || out.Total != 1 || out.Items[0].Kind != "waiting" || out.Items[0].WaitingMinutes != 31 {
		t.Fatal(out, err)
	}
	before, err := e.Store.AdminAttention(context.Background(), "", now.Add(-2*time.Minute), 30)
	if err != nil || before.Total != 0 {
		t.Fatal("too early", before, err)
	}
	scoped, err := e.Store.AdminAttention(context.Background(), "bsd", now, 30)
	if err != nil || scoped.Total != 0 {
		t.Fatal("wrong branch", scoped, err)
	}
	disabled, err := e.Store.AdminAttention(context.Background(), "", now, 0)
	if err != nil || disabled.Total != 0 {
		t.Fatal("disabled alert", disabled, err)
	}
	psych := mondayOnlinePsych(e)
	online := makeUrgent(t, e, "onlineattention@example.test", "online", "")
	path := "/api/admin/urgent-requests/" + online.Request.BookingCode
	body := map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}
	if status := admin.Do("POST", path+"/book", body, nil); status != 200 {
		t.Fatal(status)
	}
	sitePsych := e.SeedPsychologist(store.NewPsychologist{Name: "Site Psych", SessionTypes: []string{"in_person"}, LocationIDs: []string{"bsd"}, ServiceIDs: []string{"adult-60"}})
	if err := e.Store.SetWeeklyHours(context.Background(), "", sitePsych, []schedule.WeeklyHours{{Weekday: time.Monday, Start: schedule.HM(9, 0), End: schedule.HM(13, 0), Mode: schedule.InPerson, LocationID: "bsd"}}); err != nil {
		t.Fatal(err)
	}
	var onsite urgentCreated
	if status := e.Client().Do("POST", "/api/urgent-requests", map[string]any{"customerName": "Check In Client", "email": "checkin@example.test", "sessionType": "onsite", "locationId": "bsd", "acknowledged": true}, &onsite); status != 201 {
		t.Fatal(status)
	}
	sitePath := "/api/admin/urgent-requests/" + onsite.Request.BookingCode
	if status := admin.Do("POST", sitePath+"/book", map[string]any{"psychologistId": sitePsych, "serviceId": "adult-60", "start": nextMonday9}, nil); status != 200 {
		t.Fatal(status)
	}
	e.Clock.Set(nextMonday9.Add(-15 * time.Minute))
	admin.Login("attention@example.test", "staff password")
	var result store.AdminAttention
	if status := admin.Do("GET", "/api/admin/attention", nil, &result); status != 200 || result.Total != 2 || result.Items[0].Kind != "check_in" || result.Items[1].Kind != "meeting_link" {
		t.Fatal(status, result)
	}
	if status := admin.Do("GET", "/api/admin/attention?location=bsd", nil, &result); status != 200 || result.Total != 1 || result.Items[0].Code != onsite.Request.BookingCode {
		t.Fatal(status, result)
	}
	if status := admin.Do("POST", sitePath+"/check-in", map[string]any{}, nil); status != 204 {
		t.Fatal(status)
	}
	if status := admin.Do("POST", path+"/send-meeting-link", map[string]string{"value": "https://meet.google.com/abc-defg-hij"}, nil); status != 204 {
		t.Fatal(status)
	}
	if status := admin.Do("GET", "/api/admin/attention", nil, &result); status != 200 || result.Total != 0 {
		t.Fatal("resolved work remains", status, result)
	}
	if status := e.Client().Do("GET", "/api/admin/attention", nil, nil); status != 401 {
		t.Fatal(status)
	}
}
