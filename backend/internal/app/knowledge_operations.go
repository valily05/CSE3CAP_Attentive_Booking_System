package app

import (
	"context"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	"careconnect/internal/domain/wib"
	"careconnect/internal/platform/knowledge"
	"careconnect/internal/store"
)

// KnowledgeOperation is a bounded, local-only result or clarification.
type KnowledgeOperation struct {
	Status    string                  `json:"status,omitempty"`
	Period    string                  `json:"period,omitempty"`
	Href      string                  `json:"href,omitempty"`
	Metrics   []KnowledgeMetric       `json:"metrics,omitempty"`
	Range     string                  `json:"range,omitempty"`
	Operation string                  `json:"operation"`
	Branch    string                  `json:"branch"`
	Date      string                  `json:"date"`
	Needs     string                  `json:"needs,omitempty"`
	Records   []store.KnowledgeRecord `json:"records"`
	More      bool                    `json:"more"`
	Offset    int                     `json:"offset"`
}

var branchWords = regexp.MustCompile(`(?i)\b(bsd|tangerang|jakarta|malang|online|all branches|semua cabang)\b`)
var listWords = regexp.MustCompile(`(?i)\b(how many|list|show|see|find|which|who|daftar|lihat|tampilkan|siapa|berapa|full|all|semua)\b`)
var clientWords = regexp.MustCompile(`(?i)\b(clients?|customers?|klien|pelanggan)\b`)
var sessionWords = regexp.MustCompile(`(?i)\b(schedules?|sessions?|appointments?|bookings?|jadwal|sesi)\b`)
var comingWords = regexp.MustCompile(`(?i)\b(coming|visiting|arriving|datang|kunjungan)\b`)
var priorityWords = regexp.MustCompile(`(?i)\b(priority|urgent|prioritas)\b`)

func branchFromQuestion(q string) string {
	b := strings.ToLower(branchWords.FindString(q))
	switch b {
	case "tangerang":
		return "bsd"
	case "all branches", "semua cabang":
		return "all"
	}
	return b
}
func validOperation(op string) bool {
	return op == "branch_clients" || op == "branch_schedule" || op == "priority_queue"
}
func operationQuestion(q string) bool {
	return priorityWords.MatchString(q) && listWords.MatchString(q) || branchWords.MatchString(q) && (listWords.MatchString(q) || sessionWords.MatchString(q) || comingWords.MatchString(q)) || listWords.MatchString(q) && clientWords.MatchString(q)
}

// operationLookup supports bounded admin reads. Neither queries nor records go to Gemini.
func (a *App) operationLookup(ctx context.Context, actor Actor, in KnowledgeInput) (KnowledgeAnswer, error) {
	out := KnowledgeAnswer{Kind: "client_operations"}
	v := &KnowledgeOperation{Operation: in.Operation, Branch: in.Branch, Date: in.LookupDate, Records: []store.KnowledgeRecord{}, Offset: in.Offset}
	out.Operation = v
	if !actor.IsAdmin() {
		return out, ErrForbidden
	}
	if v.Branch == "" {
		v.Branch = in.ContextBranch
	}
	q := strings.ToLower(in.Question)
	if v.Operation != "" && !validOperation(v.Operation) || v.Offset < 0 || v.Offset > 10000 || v.Offset%20 != 0 {
		return out, ErrBadRequest
	}
	branches := branchWords.FindAllString(q, -1)
	unique := map[string]bool{}
	for _, b := range branches {
		unique[branchFromQuestion(b)] = true
	}
	if len(unique) > 1 && (!clientWords.MatchString(q) || !listWords.MatchString(q)) {
		v.Needs = "branch"
		v.Branch = ""
		return out, nil
	}
	branch := branchFromQuestion(q)
	if branch != "" {
		v.Branch = branch
	}
	if v.Operation == "" {
		switch {
		case priorityWords.MatchString(q):
			v.Operation = "priority_queue"
		case clientWords.MatchString(q) && listWords.MatchString(q):
			v.Operation = "branch_clients"
		case sessionWords.MatchString(q):
			v.Operation = "branch_schedule"
		}
		// Only fixed labels may reach an optional model classifier; raw user text is never used.
		if v.Operation == "" {
			if classifier, ok := a.knowledge.(knowledge.IntentClassifier); ok {
				hints := []string{}
				if branchWords.MatchString(q) {
					hints = append(hints, "branch")
				}
				if comingWords.MatchString(q) {
					hints = append(hints, "coming")
				}
				if clientWords.MatchString(q) {
					hints = append(hints, "clients")
				}
				if sessionWords.MatchString(q) {
					hints = append(hints, "sessions")
				}
				if priorityWords.MatchString(q) {
					hints = append(hints, "priority")
				}
				if listWords.MatchString(q) {
					hints = append(hints, "list")
				}
				if len(hints) > 0 && a.beginKnowledge(actor.UserID) {
					intent, err := classifier.Classify(ctx, hints)
					a.endKnowledge()
					if err == nil && ((intent == "branch_clients" && clientWords.MatchString(q)) || (intent == "branch_schedule" && (sessionWords.MatchString(q) || comingWords.MatchString(q))) || (intent == "priority_queue" && priorityWords.MatchString(q))) {
						v.Operation = intent
					}
				}
			}
		}
	}
	if v.Operation == "" && comingWords.MatchString(q) {
		v.Operation = "branch_schedule"
	}
	if !validOperation(v.Operation) {
		v.Needs = "operation"
		return out, nil
	}
	if v.Operation == "branch_clients" {
		v.Branch = "all"
	}
	if v.Branch == "" {
		if v.Operation != "priority_queue" {
			v.Needs = "branch"
			return out, nil
		}
		v.Branch = "all"
	}
	switch v.Branch {
	case "bsd", "jakarta", "malang", "online", "all":
	default:
		return out, ErrBadRequest
	}

	if v.Operation == "branch_schedule" {
		day, ok := lookupDay(a.clock.Now(), q, in.LookupDate)
		if !ok {
			v.Needs = "date"
			return out, nil
		}
		v.Date = day.Format(time.DateOnly)
		params := url.Values{"date": {v.Date}}
		if v.Branch != "all" {
			params.Set("branch", v.Branch)
		}
		v.Href = "/admin/schedules?" + params.Encode()
	}
	v.Status = in.Status
	for _, pair := range []struct{ word, status string }{{"archived", "archived"}, {"cancelled", "cancelled"}, {"canceled", "cancelled"}, {"no-show", "no_show"}, {"no show", "no_show"}, {"missed", "no_show"}, {"completed", "completed"}, {"attended", "attended"}, {"pending", "pending"}, {"contacted", "contacted"}, {"checked in", "checked_in"}, {"assigned", "assigned"}, {"confirmed", "confirmed"}, {"ready", "ready"}} {
		if strings.Contains(q, pair.word) {
			v.Status = pair.status
			break
		}
	}
	switch v.Status {
	case "", "archived", "cancelled", "no_show", "completed", "attended", "pending", "contacted", "checked_in", "assigned", "confirmed", "ready", "ALL":
	default:
		return out, ErrBadRequest
	}
	if v.Operation == "branch_schedule" && v.Status == "completed" {
		v.Status = "attended"
	}
	if v.Operation == "priority_queue" && regexp.MustCompile(`\ball\s+(?:priority\s+|urgent\s+)?requests?\b`).MatchString(q) {
		v.Status = "ALL"
	}
	switch v.Operation {
	case "branch_clients":
		if v.Status != "archived" {
			v.Status = ""
		}
	case "branch_schedule":
		switch v.Status {
		case "", "confirmed", "attended", "no_show", "cancelled", "waiting_payment", "expired", "paid_late":
		default:
			v.Needs = "booking_status"
			return out, nil
		}
	case "priority_queue":
		switch v.Status {
		case "", "pending", "contacted", "checked_in", "assigned", "confirmed", "completed", "cancelled", "ready", "ALL":
		default:
			v.Needs = "request_status"
			return out, nil
		}
	}
	day := wib.StartOfDay(a.clock.Now())
	if v.Date != "" {
		var err error
		day, err = time.ParseInLocation(time.DateOnly, v.Date, wib.Zone)
		if err != nil {
			return out, ErrBadRequest
		}
	}
	records, more, err := a.store.KnowledgeRecords(ctx, v.Operation, v.Branch, day, v.Offset, v.Status)
	if err != nil {
		return out, err
	}
	if v.Operation == "branch_clients" || v.Operation == "branch_schedule" || v.Operation == "priority_queue" {
		count, err := a.store.KnowledgeRecordCount(ctx, v.Operation, v.Branch, day, v.Status)
		if err != nil {
			return out, err
		}
		v.Metrics = []KnowledgeMetric{{Key: "matchingRecords", Value: fmt.Sprint(count)}}
	}
	if v.Operation == "priority_queue" {
		v.Href = "/admin/urgent-requests"
		if v.Branch != "all" {
			v.Href += "?branch=" + url.QueryEscape(v.Branch)
		}
	}
	v.Records = records
	v.More = more
	return out, nil
}
func lookupDay(now time.Time, q, explicit string) (time.Time, bool) {
	day := wib.StartOfDay(now)
	if explicit != "" {
		switch explicit {
		case "today":
			return day, true
		case "tomorrow":
			return day.AddDate(0, 0, 1), true
		}
		d, e := time.ParseInLocation(time.DateOnly, explicit, wib.Zone)
		return d, e == nil
	}
	dates := chatDate.FindAllString(q, -1)
	if len(dates) > 1 {
		return day, false
	}
	if len(dates) == 1 {
		d, e := time.ParseInLocation(time.DateOnly, dates[0], wib.Zone)
		return d, e == nil
	}
	if unsupportedChatDate.MatchString(q) {
		return day, false
	}
	if strings.Contains(q, "tomorrow") || strings.Contains(q, "besok") {
		day = day.AddDate(0, 0, 1)
	}
	if strings.Contains(q, "yesterday") || strings.Contains(q, "kemarin") {
		day = day.AddDate(0, 0, -1)
	}
	return day, true
}

// KnowledgeFeedback saves evaluation metadata without training a provider.
func (a *App) KnowledgeFeedback(ctx context.Context, actor Actor, id string, index int, helpful bool, reason string) error {
	if !actor.IsAdmin() {
		return ErrForbidden
	}
	if !isUUID(id) || index < 0 || index > 39 {
		return ErrBadRequest
	}
	switch reason {
	case "", "incorrect", "irrelevant", "missing_information":
	default:
		return ErrBadRequest
	}
	return a.store.SaveKnowledgeFeedback(ctx, actor.UserID, id, index, helpful, reason)
}
