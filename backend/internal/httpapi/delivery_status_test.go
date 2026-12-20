package httpapi_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"careconnect/internal/domain/notify"
	"careconnect/internal/store"

	"careconnect/internal/httpapi/apitest"
)

func TestDeliveryRetryRequiresAdminAndExplicitConfirmation(t *testing.T) {
	e := apitest.New(t)
	path := "/api/admin/messages/00000000-0000-0000-0000-000000000001/retry"
	if code := e.Client().Do("POST", path, map[string]bool{"confirm": true}, nil); code != 401 {
		t.Fatalf("anonymous retry=%d", code)
	}
	client := e.SignUpClient("Test client", "retry-client@example.test", false)
	if code := client.Do("POST", path, map[string]bool{"confirm": true}, nil); code != 403 {
		t.Fatalf("client retry=%d", code)
	}
	admin := e.StaffUser("admin", "retry-admin@example.test", "")
	if code := admin.Do("POST", path, map[string]bool{"confirm": false}, nil); code != 400 {
		t.Fatalf("unconfirmed retry=%d", code)
	}
	if code := admin.Do("POST", path, map[string]bool{"confirm": true}, nil); code != 404 {
		t.Fatalf("nonexistent retry=%d", code)
	}
}

func TestManualRetryRechecksCurrentBookingAndDoesNotSendCancelledReminder(t *testing.T) {
	w := bookedMonday(t, nextMonday9)
	b, err := w.e.Store.GetBooking(context.Background(), w.booking.ID)
	if err != nil {
		t.Fatal(err)
	}
	at := nextMonday9.Add(-24 * time.Hour)
	err = w.e.Store.DeliverMessage(context.Background(), store.Message{ClientID: b.ClientID, BookingID: b.ID, Kind: notify.ReminderFirst, SentAt: at}, func() error { return errors.New("simulated failure") })
	if err == nil {
		t.Fatal("expected provider failure")
	}
	rows, err := w.e.Store.DeliveredMessages(context.Background())
	if err != nil || len(rows) != 1 {
		t.Fatalf("delivery metadata: %v", err)
	}
	w.e.Clock.Set(at.Add(time.Minute))
	admin := w.e.StaffUser("admin", "cancel-retry-admin@example.test", "")
	if code := admin.Do("POST", "/api/bookings/"+b.ID+"/cancel", map[string]string{"reason": "other"}, nil); code != 204 {
		t.Fatalf("cancel=%d", code)
	}
	before := len(w.e.Mail.To("rina@example.test"))
	if code := admin.Do("POST", "/api/admin/messages/"+rows[0].ID+"/retry", map[string]bool{"confirm": true}, nil); code != 409 {
		t.Fatalf("cancelled retry=%d", code)
	}
	if len(w.e.Mail.To("rina@example.test")) != before {
		t.Fatal("cancelled reminder sent")
	}
}
