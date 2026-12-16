package knowledge

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestGeminiRequestAndEvidenceValidation(t *testing.T) {
	evidence := []Evidence{{ID: "S1", Title: "Test procedure", Text: "A fictional procedure: contact the test administrator."}}
	provider := &Gemini{Key: "test-secret", Model: "gemini-test", Client: &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent" || r.Header.Get("x-goog-api-key") != "test-secret" || r.Header.Get("Authorization") != "" || r.URL.RawQuery != "" {
			t.Fatal("unexpected provider destination")
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		config := body["generationConfig"].(map[string]any)
		if body["tools"] != nil || config["maxOutputTokens"] != float64(1600) || config["responseMimeType"] != "application/json" || config["responseJsonSchema"] == nil || body["systemInstruction"] == nil {
			t.Fatalf("unsafe payload: %v", body)
		}
		result := Result{Found: true, Claims: []Claim{{Text: "Contact the test administrator.", Source: "S1", Quote: "contact the test administrator."}}}
		content, _ := json.Marshal(result)
		wire, _ := json.Marshal(map[string]any{"candidates": []any{map[string]any{"finishReason": "STOP", "content": map[string]any{"parts": []any{map[string]any{"text": string(content)}}}}}})
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(wire))), Header: make(http.Header)}, nil
	})}}
	result, err := provider.Generate(context.Background(), "What should I do?", []string{"test procedure"}, evidence)
	if err != nil || !result.Found || len(result.Claims) != 1 {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	for _, bad := range []Result{
		{Found: true, Claims: []Claim{{Text: "Made up", Source: "S9", Quote: evidence[0].Text}}},
		{Found: true, Claims: []Claim{{Text: "Made up", Source: "S1", Quote: "quotation not found in source"}}},
		{Found: true}, {Found: false, Claims: result.Claims},
	} {
		if Validate(bad, evidence) == nil {
			t.Fatalf("accepted unsupported response: %+v", bad)
		}
	}
}
func TestGeminiFailureAndDisabled(t *testing.T) {
	if g, err := FromEnv(func(string) string { return "" }); g != nil || err != nil {
		t.Fatal("disabled setup should need no credentials")
	}
	if _, err := FromEnv(func(k string) string {
		if k == "KNOWLEDGE_AI_ENABLED" {
			return "true"
		}
		return ""
	}); err == nil {
		t.Fatal("missing enabled setup accepted")
	}

	for _, test := range []struct {
		status int
		body   string
	}{
		{401, "secret key"}, {429, "secret provider details"}, {403, "secret key"}, {500, "provider failure"}, {503, "overloaded"}, {302, "redirect"},
		{200, `{"candidates":[{"finishReason":"MAX_TOKENS"}]}`},
		{200, `{"promptFeedback":{"blockReason":"SAFETY"}}`},
		{200, `{"candidates":[{"finishReason":"SAFETY"}]}`},
		{200, `{"candidates":[]}`}, {200, `invalid`}, {200, strings.Repeat(" ", 129<<10)},
		{200, geminiWire(`{"claims":[]}`)},
		{200, geminiWire(`{"found":false,"claims":[],"extra":true}`)},
		{200, geminiWire(`{"found":true,"claims":[{"text":"Invented", "source":"S9", "quote":"not a valid quote"}]}`)},
	} {
		calls := 0
		p := &Gemini{Model: "gemini-test", Client: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
			calls++
			return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(test.body)), Header: make(http.Header)}, nil
		})}}
		if _, err := p.Generate(context.Background(), "question", nil, nil); !errors.Is(err, ErrUnavailable) {
			t.Fatalf("expected sanitized unavailable, got %v", err)
		}
		if calls != 1 {
			t.Fatal("provider errors must not be retried")
		}
	}
}

func geminiWire(text string) string {
	b, _ := json.Marshal(map[string]any{"candidates": []any{map[string]any{"finishReason": "STOP", "content": map[string]any{"parts": []any{map[string]any{"text": text}}}}}})
	return string(b)
}

func TestGeminiConfigAndAbstention(t *testing.T) {
	for _, model := range []string{"gemini-3.5-flash-lite", "../secret", "gemini-test?key=secret", "https://example.test"} {
		g, err := FromEnv(func(k string) string {
			switch k {
			case "KNOWLEDGE_AI_ENABLED":
				return "true"
			case "GEMINI_API_KEY":
				return " test-key "
			case "GEMINI_MODEL":
				return model
			}
			return ""
		})
		if model == "gemini-3.5-flash-lite" {
			if err != nil || g.(*Gemini).Key != "test-key" || g.(*Gemini).Client.Timeout.Seconds() != 30 {
				t.Fatal("valid config rejected")
			}
		} else if err == nil {
			t.Fatal("unsafe model identifier accepted")
		}
	}
	p := &Gemini{Model: "gemini-test", Client: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(geminiWire(`{"found":false,"claims":[]}`)))}, nil
	})}}
	if r, err := p.Generate(context.Background(), "question", nil, nil); err != nil || r.Found || len(r.Claims) != 0 {
		t.Fatal("abstention rejected")
	}
}

func TestGeminiNetworkFailureAndCancellation(t *testing.T) {
	for _, cancelled := range []bool{false, true} {
		ctx, cancel := context.WithCancel(context.Background())
		if cancelled {
			cancel()
		}
		p := &Gemini{Model: "gemini-test", Client: &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
			if cancelled && r.Context().Err() == nil {
				t.Fatal("request lost cancellation")
			}
			return nil, errors.New("private network failure")
		})}}
		_, err := p.Generate(ctx, "question", nil, nil)
		cancel()
		if !errors.Is(err, ErrUnavailable) || strings.Contains(err.Error(), "private") {
			t.Fatal("unsanitized transport failure")
		}
	}
}
