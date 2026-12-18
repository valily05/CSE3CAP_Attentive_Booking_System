package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"

	"careconnect/internal/httpapi/apitest"
)

func TestTabSessionsStayIndependentInSharedBrowser(t *testing.T) {
	e := apitest.New(t)
	e.StaffUser("admin", "tab-admin@example.test", "")
	e.SignUpClient("Tab Client", "tab-client@example.test", false)
	jar, _ := cookiejar.New(nil)
	client := &http.Client{Jar: jar, Transport: e.Server.Client().Transport}
	request := func(method, path, tab, email, password string) (int, string) {
		t.Helper()
		var body io.Reader
		if email != "" {
			raw, err := json.Marshal(map[string]string{"email": email, "password": password})
			if err != nil {
				t.Fatal(err)
			}
			body = bytes.NewReader(raw)
		}
		req, err := http.NewRequestWithContext(context.Background(), method, e.Server.URL+path, body)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if tab != "" {
			req.Header.Set("X-Attentive-Tab", tab)
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var payload struct {
			Role string `json:"role"`
		}
		if res.StatusCode == http.StatusOK {
			if err := json.NewDecoder(res.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
		}
		for _, cookie := range res.Cookies() {
			if !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteLaxMode {
				t.Fatal("session cookie protections changed")
			}
		}
		return res.StatusCode, payload.Role
	}
	a, b, fresh := strings.Repeat("a", 32), strings.Repeat("b", 32), strings.Repeat("c", 32)
	if status, _ := request("POST", "/api/auth/login", "", "tab-admin@example.test", "staff password"); status != 200 {
		t.Fatal("legacy API login failed")
	}
	if status, _ := request("GET", "/api/auth/me", fresh, "", ""); status != 401 {
		t.Fatalf("new tab inherited legacy login: %d", status)
	}
	if status, role := request("POST", "/api/auth/login", a, "tab-admin@example.test", "staff password"); status != 200 || role != "admin" {
		t.Fatal("admin tab login failed")
	}
	if status, _ := request("GET", "/api/auth/me", b, "", ""); status != 401 {
		t.Fatal("new tab inherited admin login")
	}
	if status, role := request("POST", "/api/auth/login", b, "tab-client@example.test", "correct horse!"); status != 200 || role != "client" {
		t.Fatal("client tab login failed")
	}
	if status, role := request("GET", "/api/auth/me", a, "", ""); status != 200 || role != "admin" {
		t.Fatal("client login changed admin tab")
	}
	if status, _ := request("POST", "/api/auth/logout", b, "", ""); status != 204 {
		t.Fatal("client logout failed")
	}
	if status, role := request("GET", "/api/auth/me", a, "", ""); status != 200 || role != "admin" {
		t.Fatal("client logout changed admin tab")
	}
	if status, _ := request("GET", "/api/auth/me", b, "", ""); status != 401 {
		t.Fatal("signed-out tab still authenticated")
	}
	if status, _ := request("GET", "/api/auth/me", "invalid", "", ""); status != 400 {
		t.Fatal("invalid tab selector accepted")
	}
}
