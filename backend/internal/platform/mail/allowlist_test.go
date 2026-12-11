package mail

import (
	"context"
	"testing"
)

func TestStagingRecipientFilter(t *testing.T) {
	recorder := &Recorder{}
	sender := recipientFilter{sender: recorder, allowed: map[string]bool{"tester@example.test": true}}
	if err := sender.Send(context.Background(), Email{To: "client@example.test"}); err == nil {
		t.Fatal("non-test recipient accepted")
	}
	if err := sender.Send(context.Background(), Email{To: "tester@example.test"}); err != nil {
		t.Fatal(err)
	}
	if len(recorder.Sent()) != 1 {
		t.Fatal("blocked message reached provider")
	}
}
func TestStagingRecipientConfig(t *testing.T) {
	_, err := FromEnv(func(key string) string {
		if key == "MAIL_ALLOWED_RECIPIENTS" {
			return "*@example.test"
		}
		return ""
	})
	if err == nil {
		t.Fatal("wildcard accepted")
	}
}
