package store_test

import (
	"errors"
	"testing"
	"time"

	"careconnect/internal/domain/booking"
	"careconnect/internal/domain/reports"
	"careconnect/internal/store"
)

func TestReportRows_OnlyBookingsInThePeriod(t *testing.T) {
	w := seed(t, 1)
	in, err := w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM))
	must(t, err)
	must(t, w.s.MarkAttendance(ctx, store.Attendance{BookingID: in.ID, Status: booking.NoShow, At: tenAM.Add(time.Hour)}))
	_, err = w.s.CreateBooking(ctx, w.booking(w.clients[0], tenAM.AddDate(0, 1, 0)))
	must(t, err)

	got, err := w.s.ReportRows(ctx, tenAM.AddDate(0, 0, -1), tenAM.AddDate(0, 0, 6))
	must(t, err)

	want := reports.Row{Status: booking.NoShow, PsychologistID: w.psychID, Place: "bsd", ServiceID: "adult-60"}
	if len(got) != 1 || got[0] != want {
		t.Fatalf("rows = %+v, want [%+v]", got, want)
	}
}

func TestSettings_DefaultsMatchTheAppendixAndCanBeChanged(t *testing.T) {
	s := seed(t, 0).s
	got, err := s.Settings(ctx)
	must(t, err)
	want := store.Settings{UrgentWaitWarning: 30 * time.Minute, MinLead: 24 * time.Hour, ChangeCutoff: 8 * time.Hour, Break: 15 * time.Minute,
		ReminderFirst: 24 * time.Hour, ReminderSecond: 2 * time.Hour, FollowUpAfter: 60 * 24 * time.Hour, FollowUpCooldown: 30 * 24 * time.Hour}
	if got != want {
		t.Fatalf("defaults = %+v\nwant       %+v", got, want)
	}

	got.FollowUpAfter = 90 * 24 * time.Hour
	must(t, s.UpdateSettings(ctx, got, ""))
	again, err := s.Settings(ctx)
	must(t, err)
	if again.FollowUpAfter != 90*24*time.Hour {
		t.Fatalf("follow-up after = %v", again.FollowUpAfter)
	}
}

func TestSettings_FollowUpMustBe30_60Or90Days(t *testing.T) {
	s := seed(t, 0).s
	cur, err := s.Settings(ctx)
	must(t, err)
	cur.FollowUpAfter = 45 * 24 * time.Hour
	if err := s.UpdateSettings(ctx, cur, ""); !errors.Is(err, store.ErrInvalidSetting) {
		t.Fatalf("err = %v", err)
	}
}

func TestHistory_RecordsWhatChanged(t *testing.T) {
	w := seed(t, 1)
	client := w.clients[0]
	before, err := w.s.ClientByID(ctx, client)
	must(t, err)
	must(t, w.s.UpdateClientContact(ctx, client, "New Name", before.Phone, ""))
	must(t, w.s.UpdateClientContact(ctx, client, "New Name", before.Phone, ""))

	h, err := w.s.History(ctx, 2)
	must(t, err)
	if len(h) != 2 || h[0].Detail["clientName"] != "New Name" {
		t.Fatalf("history = %+v", h)
	}
	if again, ok := h[0].Detail["changes"].([]any); !ok || len(again) != 0 {
		t.Fatalf("saving the same values should record no changes: %+v", h[0].Detail)
	}
	first, ok := h[1].Detail["changes"].([]any)
	if !ok || len(first) != 1 {
		t.Fatalf("only the name changed: %+v", h[1].Detail)
	}
	if c := first[0].(map[string]any); c["field"] != "name" || c["from"] != before.Name || c["to"] != "New Name" {
		t.Fatalf("change = %+v", c)
	}
}
