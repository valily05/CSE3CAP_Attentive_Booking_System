package httpapi_test

import (
	"testing"

	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/store"
)

func TestAdminWaitingListScopeAndAccess(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	p := oneWaitingPsych(e)
	client := e.SignUpClient("Waiting Client", "waiting-admin@example.test", false)
	admin := e.StaffUser("admin", "waiting-staff@example.test", "")
	if status := client.Do("GET", "/api/admin/waiting-list", nil, nil); status != 403 {
		t.Fatalf("client access %d", status)
	}
	for _, mode := range []string{"video", "in_person"} {
		body := waitingBody(p, "2026-03-09")
		body["sessionType"] = mode
		if mode == "in_person" {
			body["locationId"] = "bsd"
		}
		if status := client.Do("POST", "/api/me/waiting-list", body, nil); status != 201 {
			t.Fatalf("join %s %d", mode, status)
		}
	}
	var result struct {
		Items []store.AdminWaitingRequest `json:"items"`
	}
	if status := admin.Do("GET", "/api/admin/waiting-list", nil, &result); status != 200 || len(result.Items) != 2 {
		t.Fatalf("all %d %+v", status, result)
	}
	if result.Items[0].ClientName != "Waiting Client" {
		t.Fatal("client name missing")
	}
	if status := admin.Do("GET", "/api/admin/waiting-list?location=bsd", nil, &result); status != 200 || len(result.Items) != 1 || result.Items[0].SessionType != "in_person" {
		t.Fatalf("branch %d %+v", status, result)
	}
	if status := admin.Do("GET", "/api/admin/waiting-list?location=jakarta", nil, &result); status != 200 || len(result.Items) != 0 {
		t.Fatalf("other branch %d %+v", status, result)
	}
}
