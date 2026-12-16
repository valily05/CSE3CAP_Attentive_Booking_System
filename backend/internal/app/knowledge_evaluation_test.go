package app

import (
	"testing"
	"time"

	"careconnect/internal/domain/wib"
)

// Regression evaluation: fixed expected routing, no client data or paid provider requests.
func TestKnowledgeIntentEvaluation(t *testing.T) {
	cases := []struct {
		q         string
		branch    string
		operation bool
		client    bool
	}{
		{"Can I see the full client list for BSD?", "bsd", true, false},
		{"Show Jakarta sessions today", "jakarta", true, false},
		{"Who's coming to BSD today?", "bsd", true, false},
		{"Which priority requests need attention?", "", true, false},
		{"Tampilkan daftar klien Malang", "malang", true, false},
		{"Lihat jadwal BSD besok", "bsd", true, false},
		{"Is Rina Test coming in today?", "", false, true},
		{"Will Rina Test be attending tomorrow?", "", false, true},
		{"Apakah Rina Test datang hari ini?", "", false, true},
		{"How do clients reschedule a booking?", "", false, false},
		{"What is our cancellation deadline?", "", false, false},
		{"Show clients with bookings in Tangerang", "bsd", true, false},
	}
	for _, c := range cases {
		t.Run(c.q, func(t *testing.T) {
			if branchFromQuestion(c.q) != c.branch || operationQuestion(c.q) != c.operation || ((naturalSubject.MatchString(c.q) || naturalWhen.MatchString(c.q)) != c.client) {
				t.Error("routing regression")
			}
		})
	}
	now := time.Date(2026, 12, 14, 0, 30, 0, 0, wib.Zone)
	for _, c := range []struct {
		q, want string
		ok      bool
	}{{"today", "2026-12-14", true}, {"tomorrow", "2026-12-15", true}, {"besok", "2026-12-15", true}, {"yesterday", "2026-12-13", true}, {"next week", "", false}, {"Monday", "", false}, {"2026-12-16", "2026-12-16", true}, {"2026-12-14 and 2026-12-15", "", false}} {
		d, ok := lookupDay(now, c.q, "")
		if ok != c.ok || (ok && d.Format(time.DateOnly) != c.want) {
			t.Errorf("date regression: %s", c.q)
		}
	}
}
