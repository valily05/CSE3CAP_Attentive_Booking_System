package store_test

import (
	"errors"
	"testing"
	"time"

	"careconnect/internal/domain/notify"
	"careconnect/internal/store"
)

func TestDeliveryFailureCanRetryWithoutDuplicateSuccess(t *testing.T) {
	w := seed(t, 1)
	b, err := w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM))
	must(t, err)
	m := store.Message{ClientID: w.clients[0], BookingID: b.ID, Kind: notify.ReminderFirst, SentAt: tenAM.Add(-24 * time.Hour)}
	calls := 0
	failure := errors.New("simulated transport failure")
	if err = w.s.DeliverMessage(ctx, m, func() error { calls++; return failure }); !errors.Is(err, failure) {
		t.Fatal("delivery failure lost")
	}
	must(t, w.s.DeliverMessage(ctx, m, func() error { calls++; return nil }))
	if err = w.s.DeliverMessage(ctx, m, func() error { calls++; return nil }); !errors.Is(err, store.ErrAlreadySent) {
		t.Fatal("duplicate delivery accepted")
	}
	if calls != 2 {
		t.Fatalf("send attempts=%d", calls)
	}
}
