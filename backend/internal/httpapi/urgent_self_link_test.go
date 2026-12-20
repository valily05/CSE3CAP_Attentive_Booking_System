package httpapi_test

import (
	"strings"
	"testing"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestUrgentSignedInClientLinksOnlyOwnVerifiedAccount(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	owner := e.SignUpClient("Owner", "self-link@example.test", false)
	other := e.SignUpClient("Other", "other-link@example.test", false)
	admin := e.StaffUser("admin", "self-link-admin@example.test", "")
	var profile struct {
		Request  store.UrgentRequest
		Activity []map[string]any
	}
	submit := func(client *apitest.Client, email, key string) urgentCreated {
		t.Helper()
		var out urgentCreated
		if status := client.Do("POST", "/api/urgent-requests", map[string]any{"customerName": "Owner", "email": email, "sessionType": "online", "acknowledged": true, "submissionKey": key}, &out); status != 201 {
			t.Fatalf("submit: %d", status)
		}
		if status := admin.Do("GET", "/api/admin/urgent-requests/"+out.Request.BookingCode, nil, &profile); status != 200 {
			t.Fatal(status)
		}
		return out
	}
	var mine struct{ Requests []store.UrgentRequest }
	own := submit(owner, "SELF-LINK@example.test", strings.Repeat("s", 43))
	ownID := profile.Request.Workflow.ClientID
	if ownID == "" || profile.Request.Workflow.LinkedAt == nil {
		t.Fatal("signed-in client was not linked")
	}
	if status := owner.Do("GET", "/api/me/urgent-requests", nil, &mine); status != 200 || len(mine.Requests) != 1 || mine.Requests[0].BookingCode != own.Request.BookingCode {
		t.Fatal("own request missing", status)
	}
	again := submit(owner, "SELF-LINK@example.test", strings.Repeat("s", 43))
	if again.Request.BookingCode != own.Request.BookingCode {
		t.Fatal("retry duplicated request")
	}
	links := 0
	for _, entry := range profile.Activity {
		if entry["action"] == "urgent:self-link" {
			links++
		}
	}
	if links != 1 {
		t.Fatalf("self link audit count %d", links)
	}
	submit(e.Client(), "self-link@example.test", strings.Repeat("g", 43))
	if profile.Request.Workflow.ClientID != "" || profile.Request.Workflow.LinkedAt != nil {
		t.Fatal("guest matched to existing account")
	}
	submit(other, "self-link@example.test", strings.Repeat("m", 43))
	if profile.Request.Workflow.ClientID != "" || profile.Request.Workflow.LinkedAt != nil {
		t.Fatal("mismatched authenticated identity linked")
	}
	submit(admin, "self-link@example.test", strings.Repeat("a", 43))
	if profile.Request.Workflow.ClientID != "" {
		t.Fatal("staff session auto-linked client identity")
	}
	if status := other.Do("GET", "/api/me/urgent-requests", nil, &mine); status != 200 || len(mine.Requests) != 0 {
		t.Fatal("other account gained access", status)
	}
}
