package mail

import (
	"context"
	"errors"
	"net/mail"
	"strings"
)

// FromEnv configures delivery and optionally restricts staging recipients.
func FromEnv(getenv func(string) string) (Sender, error) {
	sender, err := fromEnv(getenv)
	if err != nil {
		return nil, err
	}
	raw := strings.TrimSpace(getenv("MAIL_ALLOWED_RECIPIENTS"))
	if raw == "" {
		return sender, nil
	}
	allowed := map[string]bool{}
	for _, value := range strings.Split(raw, ",") {
		value = strings.ToLower(strings.TrimSpace(value))
		addr, err := mail.ParseAddress(value)
		if err != nil || addr.Address != value || strings.ContainsAny(value, "*?") {
			return nil, errors.New("MAIL_ALLOWED_RECIPIENTS must contain exact comma-separated email addresses")
		}
		allowed[value] = true
	}
	return recipientFilter{sender: sender, allowed: allowed}, nil
}

type recipientFilter struct {
	sender  Sender
	allowed map[string]bool
}

func (s recipientFilter) Send(ctx context.Context, e Email) error {
	if !s.allowed[strings.ToLower(strings.TrimSpace(e.To))] {
		return errors.New("recipient is not permitted by staging mail allowlist")
	}
	return s.sender.Send(ctx, e)
}
