package app

import (
	"context"
	"regexp"
	"strings"
	"time"

	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

// KnowledgeChatLookup is local-only operational data; it must never be persisted as AI evidence.
type KnowledgeChatLookup struct {
	Latest    bool               `json:"latest,omitempty"`
	Subject   string             `json:"subject,omitempty"`
	Query     string             `json:"query"`
	Date      string             `json:"date"`
	Clients   []KnowledgeClient  `json:"clients"`
	Schedule  *KnowledgeSchedule `json:"schedule,omitempty"`
	NeedsDate bool               `json:"needsDate,omitempty"`
	Limited   bool               `json:"limited,omitempty"`
}

var questionsForPerson = regexp.MustCompile(`(?i)^(?:what|which|how many)\s+(?:clients?|sessions?|appointments?|bookings?)\s+(?:does|do)\s+(.+?)\s+(?:have|see)\b`)
var naturalSubject = regexp.MustCompile(`(?i)^(?:is|will|was|apakah)\s+(.+?)\s+(?:be\s+)?(?:coming|booked|scheduled|attending|datang|terjadwal)\b`)
var naturalWhen = regexp.MustCompile(`(?i)^(?:when is|kapan)\s+(.+?)(?:'s|’s)?\s+(?:(?:next|latest|last|most recent)\s+)?(?:appointment|session|booking|sesi|jadwal)\b`)
var chatSubject = regexp.MustCompile(`(?i)^(?:please\s+)?(?:does|do|can|could|apakah)?\s*(?:the\s+)?(?:client\s+|customer\s+|klien\s+|psychologist\s+|psikolog\s+)?(.+?)\s+(?:have|has|punya|ada|memiliki)\b`)
var chatFor = regexp.MustCompile(`(?i)\b(?:schedule|schedules|session|sessions|appointment|appointments|booking|bookings|jadwal|sesi)\s+(?:for|of|untuk|milik)\s+(.+)$`)
var chatPossessive = regexp.MustCompile(`(?i)(?:show|check|find|when is|what is|lihat|cek)\s+(.+?)(?:'s|’s)\s+(?:schedule|booking|appointment|session)`)
var psychologistIntent = regexp.MustCompile(`(?i)\b(psychologist|psikolog)\b|\b(have|has|see|seeing|punya|ada)\b.*\b(clients|patients|klien)\b`)
var clientIntent = regexp.MustCompile(`(?i)\b(this client|that client|dis client|klien ini)\b|\b(?:client|customer|klien)\s+.+?\s+(?:have|has|ada|punya)\b`)
var subjectPrefix = regexp.MustCompile(`(?i)^(?:psychologist|psikolog|client|klien)\s+`)
var chatDate = regexp.MustCompile(`\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b`)
var chatEmail = regexp.MustCompile(`(?i)[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}`)
var chatDateSuffix = regexp.MustCompile(`(?i)\s+(?:today|tomorrow|yesterday|hari ini|besok|kemarin|on\s+[0-9]{4}-[0-9]{2}-[0-9]{2}).*$`)
var unsupportedChatDate = regexp.MustCompile(`(?i)\b(next|last|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday|minggu|bulan|senin|selasa|rabu|kamis|jumat|sabtu|kemarin lusa)\b`)

func (a *App) chatLookup(ctx context.Context, actor Actor, in KnowledgeInput) (KnowledgeAnswer, error) {
	out := KnowledgeAnswer{Kind: "client_selection"}
	result := &KnowledgeChatLookup{Clients: []KnowledgeClient{}}
	out.Lookup = result
	if in.LookupLatest {
		in.Question = "when is " + in.LookupQuery + " latest session"
	}
	result.Latest = latestSessionQuestion(in.Question)
	if psychologistIntent.MatchString(in.Question) || (questionsForPerson.MatchString(in.Question) && clientWords.MatchString(in.Question)) {
		result.Subject = "psychologist"
	} else if clientIntent.MatchString(in.Question) {
		result.Subject = "client"
	}
	today := wib.StartOfDay(a.clock.Now())
	date := in.LookupDate
	if date == "" {
		dates := chatDate.FindAllString(in.Question, -1)
		switch {
		case len(dates) > 1:
			result.NeedsDate = true
			return out, nil
		case len(dates) == 1:
			date = dates[0]
		case unsupportedChatDate.MatchString(in.Question) && !latestSessionQuestion(in.Question):
			result.NeedsDate = true
			return out, nil
		case strings.Contains(strings.ToLower(in.Question), "tomorrow") || strings.Contains(strings.ToLower(in.Question), "besok"):
			date = today.AddDate(0, 0, 1).Format(time.DateOnly)
		case strings.Contains(strings.ToLower(in.Question), "yesterday") || strings.Contains(strings.ToLower(in.Question), "kemarin"):
			date = today.AddDate(0, 0, -1).Format(time.DateOnly)
		default:
			date = today.Format(time.DateOnly)
		}
	}
	switch date {
	case "today":
		date = today.Format(time.DateOnly)
	case "tomorrow":
		date = today.AddDate(0, 0, 1).Format(time.DateOnly)
	}
	if _, err := time.ParseInLocation(time.DateOnly, date, wib.Zone); err != nil {
		return out, ErrBadRequest
	}
	result.Date = date
	if in.PsychologistID != "" {
		schedule, err := a.knowledgeRequestedSchedule(ctx, actor, in.PsychologistID, "psychologist", date, in.Question)
		if err != nil {
			return out, err
		}
		out.Kind = "psychologist_schedule"
		result.Subject = "psychologist"
		result.Schedule = &schedule
		result.Date = schedule.Date
		return out, nil
	}
	if in.ClientID != "" {
		schedule, err := a.knowledgeRequestedSchedule(ctx, actor, in.ClientID, "client", date, in.Question)
		if err != nil {
			return out, err
		}
		out.Kind = "client_schedule"
		result.Schedule = &schedule
		result.Date = schedule.Date
		return out, nil
	}
	query := strings.TrimSpace(in.LookupQuery)
	if query == "" {
		if email := chatEmail.FindString(in.Question); email != "" {
			query = email
		} else {
			for _, pattern := range []*regexp.Regexp{questionsForPerson, naturalSubject, naturalWhen, chatSubject, chatFor, chatPossessive} {
				match := pattern.FindStringSubmatch(strings.TrimSpace(in.Question))
				if len(match) > 1 {
					query = match[1]
					break
				}
			}
		}
	}
	query = chatDateSuffix.ReplaceAllString(query, "")
	query = subjectPrefix.ReplaceAllString(query, "")
	query = strings.Trim(query, " \t\r\n?.!\"'")
	switch strings.ToLower(query) {
	case "this client", "that client", "the client", "client", "dis client", "this", "klien ini", "klien itu", "ini":
		query = ""
	}
	if len(query) > 100 {
		query = ""
	}
	if naturalWhen.MatchString(in.Question) && strings.HasSuffix(strings.ToLower(query), "s") {
		exact, err := a.store.KnowledgePsychologists(ctx, query)
		if err != nil {
			return out, err
		}
		if len(exact) == 0 {
			alternative, err := a.store.KnowledgePsychologists(ctx, strings.TrimSuffix(query, "s"))
			if err != nil {
				return out, err
			}
			if len(alternative) > 0 {
				query = strings.TrimSuffix(query, "s")
			}
		}
	}
	result.Query = query
	if query == "" {
		return out, nil
	}

	matches := []KnowledgeClient{}
	if result.Subject != "psychologist" {
		clients, err := a.KnowledgeClients(ctx, actor, query)
		if err != nil {
			return out, err
		}
		matches = append(matches, clients...)
	}
	if result.Subject != "client" {
		psychs, err := a.store.KnowledgePsychologists(ctx, query)
		if err != nil {
			return out, err
		}
		for _, p := range psychs {
			matches = append(matches, KnowledgeClient{ID: p.ID, Name: p.Name, Role: "psychologist"})
		}
	}
	result.Limited = len(matches) >= 20
	if len(matches) > 20 {
		matches = matches[:20]
	}
	result.Clients = matches
	if len(matches) == 1 {
		var schedule KnowledgeSchedule
		var err error
		if matches[0].Role == "psychologist" {
			schedule, err = a.knowledgeRequestedSchedule(ctx, actor, matches[0].ID, "psychologist", date, in.Question)
			out.Kind = "psychologist_schedule"
			result.Subject = "psychologist"
		} else {
			schedule, err = a.knowledgeRequestedSchedule(ctx, actor, matches[0].ID, "client", date, in.Question)
			out.Kind = "client_schedule"
			result.Subject = "client"
		}
		if err != nil {
			return out, err
		}
		result.Schedule = &schedule
		result.Date = schedule.Date
		result.Clients = []KnowledgeClient{}
	}
	return out, nil
}

func latestSessionQuestion(q string) bool {
	return regexp.MustCompile(`(?i)\b(latest|last|most recent)\s+(session|booking|appointment)\b`).MatchString(q)
}
func (a *App) knowledgeRequestedSchedule(ctx context.Context, actor Actor, id, role, date, question string) (KnowledgeSchedule, error) {
	if !latestSessionQuestion(question) {
		if role == "psychologist" {
			return a.KnowledgePsychologistSchedule(ctx, actor, id, date)
		}
		return a.KnowledgeClientSchedule(ctx, actor, id, date)
	}
	if err := a.requireAdmin(actor); err != nil {
		return KnowledgeSchedule{}, err
	}
	filter := store.BookingFilter{To: a.clock.Now().Add(time.Nanosecond)}
	if role == "psychologist" {
		filter.PsychologistID = id
	} else {
		filter.ClientID = id
	}
	rows, err := a.store.ListBookings(ctx, filter)
	if err != nil {
		return KnowledgeSchedule{}, err
	}
	if role == "psychologist" {
		out, err := a.KnowledgePsychologistSchedule(ctx, actor, id, date)
		if err != nil {
			return out, err
		}
		out.Bookings = nil
		for i := len(rows) - 1; i >= 0; i-- {
			if rows[i].Status == "attended" || rows[i].Status == "no_show" || rows[i].Status == "confirmed" {
				out.Bookings = rows[i : i+1]
				out.Date = rows[i].Start.In(wib.Zone).Format(time.DateOnly)
				break
			}
		}
		out.Confirmed = 0
		if len(out.Bookings) > 0 && out.Bookings[0].Status == "confirmed" {
			out.Confirmed = 1
		}
		return out, nil
	}
	out, err := a.KnowledgeClientSchedule(ctx, actor, id, date)
	if err != nil {
		return out, err
	}
	out.Bookings = nil
	for i := len(rows) - 1; i >= 0; i-- {
		if rows[i].Status == "attended" || rows[i].Status == "no_show" || rows[i].Status == "confirmed" {
			out.Bookings = rows[i : i+1]
			out.Date = rows[i].Start.In(wib.Zone).Format(time.DateOnly)
			break
		}
	}
	out.Confirmed = 0
	return out, nil
}
