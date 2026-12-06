package store_test

import (
	"errors"
	"testing"
	"time"

	"careconnect/internal/domain/booking"
	"careconnect/internal/domain/notify"
	"careconnect/internal/store"
)

func TestFollowUpCandidates_ReportLastSessionAndConsent(t *testing.T) {
	w := seed(t, 0)
	optedIn, err := w.s.CreateClient(ctx, store.NewClient{Name: "Rina Test", Email: "rina@example.test", Phone: "0812", AgreedToMessages: true})
	must(t, err)
	noConsent, err := w.s.CreateClient(ctx, store.NewClient{Name: "No Consent", Email: "nc@example.test", Phone: "0812"})
	must(t, err)

	b, err := w.s.CreateBooking(ctx, w.booking(optedIn, tenAM))
	must(t, err)
	must(t, w.s.MarkAttendance(ctx, store.Attendance{BookingID: b.ID, Status: booking.Attended, At: tenAM.Add(time.Hour)}))
	b2, err := w.s.CreateBooking(ctx, w.booking(noConsent, tenAM.Add(75*time.Minute)))
	must(t, err)
	must(t, w.s.MarkAttendance(ctx, store.Attendance{BookingID: b2.ID, Status: booking.Attended, At: tenAM.Add(3 * time.Hour)}))
	now := tenAM.AddDate(0, 0, 61)

	got, err := w.s.FollowUpCandidates(ctx, now)
	must(t, err)

	if len(got) != 2 {
		t.Fatalf("candidates = %+v, want both clients with a session", got)
	}
	c := got[0]
	if c.ClientID != optedIn || c.FirstName != "Rina" || c.UnsubscribeToken == "" ||
		!c.LastSessionAt.Equal(tenAM) || c.LastSessionStatus != booking.Attended || c.HasUpcoming || !c.OptedIn {
		t.Fatalf("candidate = %+v", c)
	}
	if !notify.FollowUpEligible(c.FollowUpCandidate, now, notify.FollowUpRules{Inactivity: 60 * 24 * time.Hour, Cooldown: 30 * 24 * time.Hour}) {
		t.Fatal("expected Rina to be eligible")
	}
}

func TestFollowUpOptIn_ReEnablesLaterCheckIns(t *testing.T) {
	w := seed(t, 0)
	id, err := w.s.CreateClient(ctx, store.NewClient{Name: "Rina", Email: "rina@example.test", Phone: "0812"})
	must(t, err)
	b, err := w.s.CreateBooking(ctx, w.booking(id, tenAM))
	must(t, err)
	must(t, w.s.MarkAttendance(ctx, store.Attendance{BookingID: b.ID, Status: booking.Attended, At: tenAM.Add(time.Hour)}))
	must(t, w.s.RecordMessage(ctx, store.Message{ClientID: id, Kind: notify.FollowUp, SentAt: tenAM.AddDate(0, 0, 61)}))
	must(t, w.s.ClearFollowUpOptIn(ctx, id))
	now := tenAM.AddDate(0, 0, 92)

	before, err := w.s.FollowUpCandidates(ctx, now)
	must(t, err)
	if len(before) != 1 || notify.FollowUpEligible(before[0].FollowUpCandidate, now, notify.FollowUpRules{Inactivity: 60 * 24 * time.Hour, Cooldown: 30 * 24 * time.Hour}) {
		t.Fatal("expected no eligibility before opt-in")
	}

	token := before[0].UnsubscribeToken
	must(t, w.s.FollowUpOptIn(ctx, token))

	after, err := w.s.FollowUpCandidates(ctx, now)
	must(t, err)
	if !notify.FollowUpEligible(after[0].FollowUpCandidate, now, notify.FollowUpRules{Inactivity: 60 * 24 * time.Hour, Cooldown: 30 * 24 * time.Hour}) {
		t.Fatal("expected eligible after opt-in")
	}
}

func TestUnsubscribe_OneClickByTokenStopsFollowUps(t *testing.T) {
	w := seed(t, 0)
	id, err := w.s.CreateClient(ctx, store.NewClient{Name: "Rina", Email: "rina@example.test", Phone: "0812", AgreedToMessages: true})
	must(t, err)
	b, err := w.s.CreateBooking(ctx, w.booking(id, tenAM))
	must(t, err)
	must(t, w.s.MarkAttendance(ctx, store.Attendance{BookingID: b.ID, Status: booking.Attended, At: tenAM.Add(time.Hour)}))
	now := tenAM.AddDate(0, 0, 61)
	before, err := w.s.FollowUpCandidates(ctx, now)
	must(t, err)

	must(t, w.s.Unsubscribe(ctx, before[0].UnsubscribeToken))

	after, err := w.s.FollowUpCandidates(ctx, now)
	must(t, err)
	if len(after) != 0 {
		t.Fatalf("unsubscribed client still a candidate: %+v", after)
	}
	if err := w.s.Unsubscribe(ctx, "not-a-real-token"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("bad token = %v, want ErrNotFound", err)
	}
}
