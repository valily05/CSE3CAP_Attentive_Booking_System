package httpapi_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestUrgentReceiptProgressUpdatesAndCancellation(t *testing.T) {
	t.Setenv("URGENT_WHATSAPP_NUMBER", "+628123456789")
	e := apitest.New(t)
	e.SeedCatalog()
	psych := mondayOnlinePsych(e)
	admin := e.StaffUser("super_admin", "admin@example.test", "")
	request := makeUrgent(t, e, "receipt@example.test", "online", strings.Repeat("r", 43))
	path := "/api/admin/urgent-requests/" + request.Request.BookingCode
	mail := e.Mail.To("receipt@example.test")
	if len(mail) != 1 || !strings.Contains(mail[0].HTML, "https://wa.me/628123456789") || !strings.Contains(mail[0].Text, request.Request.BookingCode) || !strings.Contains(mail[0].HTML, "bukan konfirmasi janji temu") {
		t.Fatal("receipt missing details", len(mail))
	}
	makeUrgent(t, e, "receipt@example.test", "online", strings.Repeat("r", 43))
	if len(e.Mail.To("receipt@example.test")) != 1 {
		t.Fatal("retry repeated receipt")
	}
	if status := admin.Do("POST", path+"/whatsapp-received", map[string]any{}, nil); status != 204 {
		t.Fatal("WhatsApp confirmation without supplied phone", status)
	}
	body := map[string]any{"psychologistId": psych, "serviceId": "adult-60", "channel": "video", "start": nextMonday9}
	var created store.Created
	if status := admin.Do("POST", path+"/book", body, &created); status != 200 {
		t.Fatal(status)
	}
	if status := admin.Do("POST", path+"/send-meeting-link", map[string]string{"value": "https://evil.example/meet"}, nil); status != 400 {
		t.Fatal("invalid meeting URL", status)
	}
	if status := admin.Do("POST", path+"/send-meeting-link", map[string]string{"value": "https://meet.google.com/abc-defg-hij"}, nil); status != 204 {
		t.Fatal("send meeting", status)
	}
	var detail struct {
		Request  store.UrgentRequest
		Activity []map[string]any
	}
	admin.Do("GET", path, nil, &detail)
	if detail.Request.Workflow.MeetingLinkSentAt == nil {
		t.Fatal("missing sent timestamp")
	}
	if status := admin.Do("POST", path+"/meeting-joined", map[string]any{}, nil); status != 204 {
		t.Fatal(status)
	}
	if status := admin.Do("POST", path+"/readiness", map[string]string{"value": "ready"}, nil); status != 204 {
		t.Fatal(status)
	}
	body["start"] = nextMonday9.Add(75 * time.Minute)
	if status := admin.Do("POST", path+"/edit-assignment", body, nil); status != 204 {
		t.Fatal(status)
	}
	admin.Do("GET", path, nil, &detail)
	if detail.Request.Workflow.MeetingLinkSentAt != nil || detail.Request.Workflow.JoinedAt != nil || detail.Request.Workflow.Readiness != "awaiting" {
		t.Fatal("old progress survived assignment change")
	}
	messages := e.Mail.To("receipt@example.test")
	if !strings.Contains(messages[len(messages)-1].Subject, "diperbarui") {
		t.Fatal("assignment change not clearly notified")
	}
	if status := admin.Do("POST", path+"/cancel", map[string]any{}, nil); status != 204 {
		t.Fatal("cancel", status)
	}
	admin.Do("GET", path, nil, &detail)
	b, err := e.Store.GetBooking(context.Background(), created.ID)
	if err != nil || b.Status != "cancelled" || detail.Request.Status != "CANCELLED" {
		t.Fatal("cancellation out of sync", b, detail)
	}
	found := false
	for _, event := range detail.Activity {
		if strings.Contains(event["action"].(string), "cancelled") {
			found = true
		}
	}
	if !found {
		t.Fatal("missing cancellation activity")
	}
	// Cancellation returns the original time to the existing schedule.
	replacement := makeUrgent(t, e, "replacement@example.test", "online", "")
	if status := admin.Do("POST", "/api/admin/urgent-requests/"+replacement.Request.BookingCode+"/book", body, nil); status != 200 {
		t.Fatal("cancelled slot still held", status)
	}
	var settings map[string]int
	admin.Do("GET", "/api/admin/settings", nil, &settings)
	if settings["urgentWaitWarningMinutes"] != 30 {
		t.Fatal(settings)
	}
	settings["urgentWaitWarningMinutes"] = 15
	if status := admin.Do("PUT", "/api/admin/settings", settings, nil); status != 204 {
		t.Fatal("threshold", status)
	}
	var queue struct{ WaitWarningMinutes int }
	admin.Do("GET", "/api/admin/urgent-requests", nil, &queue)
	if queue.WaitWarningMinutes != 15 {
		t.Fatal(queue)
	}
}
