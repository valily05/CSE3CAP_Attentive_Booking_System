package mail

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBrevoSendsTransactionalPayload(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("api-key") != "test-key" || r.Header.Get("Content-Type") != "application/json" {
			t.Error("incorrect Brevo request")
		}
		var body struct {
			Sender      struct{ Email, Name string }
			To          []struct{ Email string }
			Subject     string
			TextContent string
			HTMLContent string
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.Sender.Email != "sender@example.test" || body.Sender.Name != "Attentive" || len(body.To) != 1 || body.To[0].Email != "client@example.test" || body.Subject != "Verify your email" || !strings.Contains(body.TextContent, "/verify?token=") || !strings.Contains(body.HTMLContent, "Verify email") {
			t.Errorf("incorrect email body: %+v", body)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"messageId":"test-id"}`))
	}))
	defer server.Close()
	s := Brevo{APIKey: "test-key", FromEmail: "sender@example.test", FromName: "Attentive", endpoint: server.URL}
	if err := s.Send(context.Background(), Email{To: "client@example.test", Subject: "Verify your email", Text: "https://example.test/verify?token=secret", HTML: `<a href="https://example.test/verify?token=secret">Verify email</a>`}); err != nil {
		t.Fatal(err)
	}
}

func TestBrevoLogsSanitizedProviderDiagnostics(t *testing.T) {
	for _, status := range []int{400, 401, 429, 500, 302} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"code":"unauthorized","message":"Key not found","api-key":"test-key","password":"private-provider-details"}`))
			}))
			defer server.Close()
			s := Brevo{APIKey: "test-key", FromEmail: "sender@example.test", endpoint: server.URL}
			err := s.Send(context.Background(), Email{To: "client@example.test", Subject: "Hello"})
			if err == nil || !strings.Contains(err.Error(), "Key not found") || !strings.Contains(err.Error(), "unauthorized") || strings.Contains(err.Error(), "private-provider-details") || strings.Contains(err.Error(), "test-key") {
				t.Fatalf("unsafe or missing error: %v", err)
			}
		})
	}
}

func TestBrevoRequiresAcknowledgementAndHonorsCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{}`))
	}))
	defer server.Close()
	s := Brevo{APIKey: "test-key", FromEmail: "sender@example.test", endpoint: server.URL}
	if err := s.Send(context.Background(), Email{To: "client@example.test"}); err == nil {
		t.Fatal("missing acknowledgement accepted")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := s.Send(ctx, Email{To: "client@example.test"}); err == nil {
		t.Fatal("cancelled request sent")
	}
	if err := s.Send(context.Background(), Email{To: "client@example.test\nBcc: other@example.test"}); !errors.Is(err, ErrHeaderInjection) {
		t.Fatal(err)
	}
}

func TestMailProviderConfiguration(t *testing.T) {
	cases := []struct {
		name   string
		values map[string]string
		want   string
		fail   bool
	}{
		{"development", nil, "smtp", false},
		{"auto brevo", map[string]string{"BREVO_API_KEY": "key", "BREVO_SENDER_EMAIL": "sender@example.test"}, "brevo", false},
		{"missing key", map[string]string{"MAIL_PROVIDER": "brevo", "BREVO_SENDER_EMAIL": "sender@example.test"}, "", true},
		{"missing sender", map[string]string{"MAIL_PROVIDER": "brevo", "BREVO_API_KEY": "key"}, "", true},
		{"unknown provider", map[string]string{"MAIL_PROVIDER": "other"}, "", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			sender, err := FromEnv(func(key string) string { return c.values[key] })
			if (err != nil) != c.fail {
				t.Fatal(err)
			}
			if err != nil {
				return
			}
			switch sender.(type) {
			case SMTP:
				if c.want != "smtp" {
					t.Fatal("wrong provider")
				}
			case Brevo:
				if c.want != "brevo" {
					t.Fatal("wrong provider")
				}
			default:
				t.Fatal("unknown sender")
			}
		})
	}
}

func TestBrevoDiagnosticRedaction(t *testing.T) {
	sender := Brevo{APIKey: "private-test-key", FromEmail: "sender@example.test"}
	email := Email{To: "client@example.test", Text: "verification-message-body", HTML: "<p>verification-message-body</p>"}
	raw := []byte(`{"code":"unauthorized","message":"private-test-key client@example.test sender@example.test verification-message-body token=verification-secret password=private-password Authorization=Bearer-secret xkeysib-other-secret","headers":{"api-key":"private-test-key"},"password":"other-password"}`)
	got := sender.errorBody(raw, email)
	for _, secret := range []string{"private-test-key", "client@example.test", "sender@example.test", "verification-message-body", "verification-secret", "private-password", "Bearer-secret", "xkeysib-other-secret", "other-password"} {
		if strings.Contains(got, secret) {
			t.Fatalf("secret appeared in sanitized diagnostic")
		}
	}
	quoted := sender.errorBody([]byte(`{"message":"password is hidden-one; \"authorization\":\"hidden-two\"; \"api-key\":\"hidden-three\""}`), email)
	for _, secret := range []string{"hidden-one", "hidden-two", "hidden-three"} {
		if strings.Contains(quoted, secret) {
			t.Fatal("quoted diagnostic secret leaked")
		}
	}

	if !strings.Contains(got, "unauthorized") {
		t.Fatal("diagnostic code missing")
	}
	for _, body := range []string{`<html>private-test-key</html>`, strings.Repeat("x", 9000)} {
		if got := sender.errorBody([]byte(body), email); strings.Contains(got, "private-test-key") || !strings.Contains(got, "omitted") {
			t.Fatal("unsafe fallback")
		}
	}
}
func TestBrevoEnvTrimsWhitespaceButDoesNotRewriteKey(t *testing.T) {
	for _, key := range []string{"  test-key \n", `"test-key"`} {
		values := map[string]string{"MAIL_PROVIDER": "brevo", "BREVO_API_KEY": key, "BREVO_SENDER_EMAIL": "sender@example.test", "SMTP_PASSWORD": "wrong-credential"}
		sender, err := FromEnv(func(name string) string { return values[name] })
		if err != nil {
			t.Fatal(err)
		}
		brevo, ok := sender.(Brevo)
		if !ok || brevo.APIKey != strings.TrimSpace(key) {
			t.Fatal("API key read from wrong variable or unexpectedly altered")
		}
	}
}
