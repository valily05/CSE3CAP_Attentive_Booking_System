package knowledge

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestIntentClassifierRejectsPrivateInputAndFailures(t *testing.T) {
	calls := 0
	status := 200
	payload := `{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\"operation\":\"branch_schedule\"}"}]}}]}`
	g := &Gemini{Key: "test-only", Model: "gemini-test", Client: &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		b, _ := io.ReadAll(r.Body)
		if strings.Contains(string(b), "Rina") || strings.Contains(string(b), "example.test") {
			t.Fatal("private input leaked")
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(payload))}, nil
	})}}
	if _, err := g.Classify(context.Background(), []string{"Rina Test"}); err == nil || calls != 0 {
		t.Fatal("unapproved label accepted")
	}
	if got, err := g.Classify(context.Background(), []string{"branch", "coming", "list"}); err != nil || got != "branch_schedule" {
		t.Fatal("valid classification rejected", got, err)
	}
	for _, s := range []int{401, 429, 500} {
		status = s
		if _, err := g.Classify(context.Background(), []string{"sessions"}); err == nil {
			t.Fatal("provider failure accepted")
		}
	}
	status = 200
	payload = `{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\"operation\":\"delete_clients\"}"}]}}]}`
	if _, err := g.Classify(context.Background(), []string{"clients"}); err == nil {
		t.Fatal("unknown tool accepted")
	}
}
