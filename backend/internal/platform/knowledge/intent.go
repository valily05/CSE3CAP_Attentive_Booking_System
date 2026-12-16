package knowledge

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

// IntentClassifier accepts fixed public labels ONLY, never user text or client data.
type IntentClassifier interface {
	Classify(context.Context, []string) (string, error)
}

// Classify maps allowlisted labels to a constrained read-only intent.
func (o *Gemini) Classify(ctx context.Context, hints []string) (string, error) {
	if len(hints) == 0 || len(hints) > 8 {
		return "", ErrUnavailable
	}
	for _, h := range hints {
		switch h {
		case "clients", "sessions", "priority", "list", "branch", "coming", "attention":
		default:
			return "", ErrUnavailable
		}
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	input, _ := json.Marshal(hints)
	body, _ := json.Marshal(map[string]any{
		"systemInstruction": map[string]any{"parts": []any{map[string]string{"text": "Classify fixed intent labels into branch_clients, branch_schedule, priority_queue or unknown. Clients plus list means branch_clients. Priority means priority_queue. Sessions or coming plus branch means branch_schedule. Never infer identities, dates or actions. Return JSON with operation only."}}},
		"contents":          []any{map[string]any{"role": "user", "parts": []any{map[string]string{"text": string(input)}}}},
		"generationConfig":  map[string]any{"maxOutputTokens": 80, "responseMimeType": "application/json", "responseJsonSchema": map[string]any{"type": "object", "required": []string{"operation"}, "additionalProperties": false, "properties": map[string]any{"operation": map[string]any{"type": "string", "enum": []string{"branch_clients", "branch_schedule", "priority_queue", "unknown"}}}}},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://generativelanguage.googleapis.com/v1beta/models/"+o.Model+":generateContent", bytes.NewReader(body))
	if err != nil {
		return "", ErrUnavailable
	}
	req.Header.Set("x-goog-api-key", o.Key)
	req.Header.Set("Content-Type", "application/json")
	client := *o.Client
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := client.Do(req)
	if err != nil {
		return "", ErrUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", ErrUnavailable
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 8193))
	if err != nil || len(raw) > 8192 {
		return "", ErrUnavailable
	}
	var wire struct {
		Candidates []struct {
			FinishReason string
			Content      struct {
				Parts []struct {
					Text         string
					Thought      bool
					FunctionCall json.RawMessage
				}
			}
		}
	}
	if json.Unmarshal(raw, &wire) != nil || len(wire.Candidates) != 1 || wire.Candidates[0].FinishReason != "STOP" || len(wire.Candidates[0].Content.Parts) != 1 {
		return "", ErrUnavailable
	}
	part := wire.Candidates[0].Content.Parts[0]
	if part.Thought || len(part.FunctionCall) > 0 {
		return "", ErrUnavailable
	}
	var out struct {
		Operation string `json:"operation"`
	}
	dec := json.NewDecoder(bytes.NewBufferString(part.Text))
	dec.DisallowUnknownFields()
	if dec.Decode(&out) != nil || dec.Decode(new(any)) != io.EOF {
		return "", ErrUnavailable
	}
	switch out.Operation {
	case "branch_clients", "branch_schedule", "priority_queue", "unknown":
		return out.Operation, nil
	}
	return "", ErrUnavailable
}
