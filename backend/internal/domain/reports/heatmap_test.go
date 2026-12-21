package reports_test

import (
	"testing"
	"time"

	"careconnect/internal/domain/booking"
	"careconnect/internal/domain/reports"
)

func TestHeatmapCountsSessionStartsInWIB(t *testing.T) {
	// Sunday UTC becomes Monday 01:30 in Jakarta.
	start := time.Date(2026, 1, 4, 18, 30, 0, 0, time.UTC)
	rows := []reports.Row{
		{StartAt: start, Status: booking.Confirmed},
		{StartAt: start, Status: booking.Attended},
		{StartAt: start, Status: booking.NoShow},
		{StartAt: start, Status: booking.Cancelled},
		{StartAt: start, Status: booking.WaitingPayment},
		{StartAt: start, Status: booking.Expired},
		{StartAt: start, Status: booking.PaidLate},
		{Status: booking.Confirmed},
		{StartAt: start.Add(-2 * time.Hour), Status: booking.Attended},
	}
	got := reports.Heatmap(rows)
	var want [7][24]int
	want[0][1] = 3
	want[6][23] = 1
	if got != want {
		t.Fatalf("unexpected WIB heatmap: %v", got)
	}
	if reports.Heatmap(nil) != ([7][24]int{}) {
		t.Fatal("empty heatmap should contain zeroes")
	}
}
