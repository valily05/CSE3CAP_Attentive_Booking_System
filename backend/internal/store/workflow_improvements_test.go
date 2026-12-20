package store_test

import (
	"errors"
	"testing"
	"time"

	"careconnect/internal/domain/notify"
	"careconnect/internal/store"
)

func TestDeliveryStatusRetryCooldownAndDeduplication(t *testing.T) {
	w := seed(t, 1)
	b, err := w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM))
	must(t, err)
	m := store.Message{ClientID: w.clients[0], BookingID: b.ID, Kind: notify.ReminderFirst, SentAt: tenAM.Add(-24 * time.Hour)}
	failure := errors.New("simulated provider failure")
	calls := 0
	err = w.s.DeliverMessage(ctx, m, func() error { calls++; return failure })
	if !errors.Is(err, failure) {
		t.Fatal("provider failure lost")
	}
	rows, err := w.s.DeliveredMessages(ctx)
	must(t, err)
	if len(rows) != 1 || rows[0].Status != "failed" || rows[0].Attempts != 1 {
		t.Fatalf("failed metadata: %+v", rows)
	}
	id := rows[0].ID
	if err = w.s.ClaimDeliveryRetry(ctx, id, "", m.SentAt.Add(59*time.Second)); !errors.Is(err, store.ErrNotChangeable) {
		t.Fatalf("cooldown: %v", err)
	}
	must(t, w.s.ClaimDeliveryRetry(ctx, id, "", m.SentAt.Add(time.Minute)))
	if err = w.s.ClaimDeliveryRetry(ctx, id, "", m.SentAt.Add(time.Minute)); !errors.Is(err, store.ErrNotChangeable) {
		t.Fatalf("duplicate retry claim: %v", err)
	}
	m.SentAt = m.SentAt.Add(time.Minute)
	must(t, w.s.DeliverMessage(ctx, m, func() error { calls++; return nil }))
	rows, err = w.s.DeliveredMessages(ctx)
	must(t, err)
	if len(rows) != 1 || rows[0].Status != "sent" || rows[0].Attempts != 2 {
		t.Fatalf("sent metadata: %+v", rows)
	}
	if _, err = w.s.DeliveryMessage(ctx, id); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("sent email offered for retry")
	}
	if err = w.s.DeliverMessage(ctx, m, func() error { calls++; return nil }); !errors.Is(err, store.ErrAlreadySent) {
		t.Fatal("duplicate accepted")
	}
	if calls != 2 {
		t.Fatalf("send attempts=%d", calls)
	}
}

func TestDeliveryPendingBlocksConcurrentSendAndManualRetryCap(t *testing.T) {
	w := seed(t, 1)
	b, err := w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM))
	must(t, err)
	m := store.Message{ClientID: w.clients[0], BookingID: b.ID, Kind: notify.ReminderFirst, SentAt: tenAM.Add(-24 * time.Hour)}
	entered, finish, done := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		done <- w.s.DeliverMessage(ctx, m, func() error { close(entered); <-finish; return errors.New("fake failure") })
	}()
	<-entered
	rows, err := w.s.DeliveredMessages(ctx)
	must(t, err)
	if len(rows) != 1 || rows[0].Status != "pending" {
		t.Fatalf("pending metadata: %+v", rows)
	}
	concurrentCalls := 0
	if err = w.s.DeliverMessage(ctx, m, func() error { concurrentCalls++; return nil }); !errors.Is(err, store.ErrAlreadySent) {
		t.Fatalf("concurrent send: %v", err)
	}
	close(finish)
	if err := <-done; err == nil {
		t.Fatal("expected simulated provider failure")
	}
	if concurrentCalls != 0 {
		t.Fatal("concurrent send was not blocked")
	}
	for range 2 {
		m.SentAt = m.SentAt.Add(2 * time.Minute)
		_ = w.s.DeliverMessage(ctx, m, func() error { return errors.New("fake failure") })
	}
	if err = w.s.ClaimDeliveryRetry(ctx, rows[0].ID, "", m.SentAt.Add(time.Minute)); !errors.Is(err, store.ErrNotChangeable) {
		t.Fatalf("retry cap: %v", err)
	}
	must(t, w.s.ClaimDeliveryRetry(ctx, rows[0].ID, "", m.SentAt.Add(25*time.Hour)))
}

func TestExpiredWaitingRequestsAreRemovedOnlyForOwnerAndAfterEndDate(t *testing.T) {
	w := seed(t, 2)
	create := func(client, day, key string) store.WaitingRequest {
		r, err := w.s.CreateWaiting(ctx, store.WaitingRequest{ClientID: client, PsychologistID: w.psychID, ServiceID: "adult-60", Date: day, DateEnd: day, Periods: []string{"morning"}, SessionType: "in_person", LocationID: "bsd", Key: key, CreatedAt: tenAM})
		must(t, err)
		return r
	}
	old := create(w.clients[0], "2026-03-16", "old")
	today := create(w.clients[0], "2026-03-17", "today")
	other := create(w.clients[1], "2026-03-16", "other")
	must(t, w.s.ExpireWaiting(ctx, "2026-03-17", w.clients[0]))
	if _, err := w.s.WaitingByID(ctx, old.ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("expired request retained")
	}
	for _, id := range []string{today.ID, other.ID} {
		_, err := w.s.WaitingByID(ctx, id)
		must(t, err)
	}
	must(t, w.s.ExpireWaiting(ctx, "2026-03-18", ""))
	all, err := w.s.WaitingRequests(ctx, "", true)
	must(t, err)
	if len(all) != 0 {
		t.Fatal("global expiry retained elapsed requests")
	}
}

func TestHistoryContainsPreviousAndNewSessionTimes(t *testing.T) {
	w := seed(t, 1)
	b, err := w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM))
	must(t, err)
	later := tenAM.Add(2 * time.Hour)
	must(t, w.s.RescheduleBooking(ctx, store.Reschedule{BookingID: b.ID, Start: later, End: later.Add(time.Hour), Break: 15 * time.Minute}))
	rows, err := w.s.History(ctx, 20)
	must(t, err)
	for _, r := range rows {
		if r.Action == "reschedule" {
			if r.PreviousStart == nil || !r.PreviousStart.Equal(tenAM) || r.NewStart == nil || !r.NewStart.Equal(later) {
				t.Fatalf("reschedule history: %+v", r)
			}
			return
		}
	}
	t.Fatal("reschedule history missing")
}
func TestClientDirectorySeparatesActivationFromVerification(t *testing.T) {
	w := seed(t, 1)
	c, err := w.s.ClientByID(ctx, w.clients[0])
	must(t, err)
	if c.AccountStatus != "no_account" || c.HasAccount {
		t.Fatalf("new client state: %+v", c)
	}
	must(t, w.s.CreateClientAccountLink(ctx, c.ID, c.Email, "activate", "", []byte("fictional-local-test-link")))
	c, err = w.s.ClientByID(ctx, c.ID)
	must(t, err)
	if c.AccountStatus != "activation_pending" || c.HasAccount {
		t.Fatal("activation link incorrectly implies an active account")
	}
	for _, verified := range []bool{false, true} {
		email := "pending@example.test"
		want := "verification_pending"
		if verified {
			email = "active@example.test"
			want = "active"
		}
		uid, err := w.s.CreateUser(ctx, store.NewUser{Email: email, PasswordHash: "test-only", Role: "client", Verified: verified})
		must(t, err)
		id, err := w.s.CreateClient(ctx, store.NewClient{UserID: uid, Name: "Fictional account", Email: email, Phone: "081200000001"})
		must(t, err)
		c, err := w.s.ClientByID(ctx, id)
		must(t, err)
		if c.AccountStatus != want || !c.HasAccount {
			t.Fatalf("account state: %s", c.AccountStatus)
		}
	}
}
