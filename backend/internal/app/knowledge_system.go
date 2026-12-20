package app

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

// SystemKnowledge describes reviewed, implemented behavior, never client records.
// Update these versioned references when the underlying workflow changes.
func (a *App) SystemKnowledge(ctx context.Context, actor Actor) ([]store.KnowledgeSource, error) {
	if !actor.IsAdmin() {
		return nil, ErrForbidden
	}
	st, err := a.store.Settings(ctx)
	if err != nil {
		return nil, err
	}
	cutoff := fmt.Sprintf("%02d:%02d", int(st.ChangeCutoff/time.Hour), int(st.ChangeCutoff/time.Minute)%60)
	makeSource := func(id, title, reference, content string) store.KnowledgeSource {
		return store.KnowledgeSource{ID: "system:" + id, Title: title, Revision: 1, Origin: "system", Reference: reference, Content: content}
	}
	return []store.KnowledgeSource{
		makeSource("overview", "How Attentive works / Cara kerja sistem", "backend/internal/httpapi/admin.go; backend/internal/app/bookings.go", "Attentive supports psychology session bookings, priority requests, schedules, client management and session waiting lists. Administrators use the dashboard to manage operational records. The knowledge assistant explains implemented system behavior; it does not perform booking changes. Dashboard data questions use local admin-only read queries for clients, psychologists, schedules, priority requests, waiting lists, reports, payment-status records, activity history, service catalog and non-secret booking settings. Working hours and client/psychologist schedules can be inspected without changing records. Operational data never becomes model evidence or a saved answer snapshot. Page navigation uses fixed internal routes. This reference is software behavior, not a clinical or refund policy."),
		makeSource("booking", "Bookings and rescheduling / Pemesanan dan ubah jadwal", "backend/internal/app/bookings.go; backend/internal/domain/booking/policy.go; backend/internal/store/admin.go", fmt.Sprintf("Clients select a psychologist, offered service, meeting format and available time. Online channels are chat, voice or video; in-person sessions require an offered location. The current minimum booking lead time is %g hours. The current break between sessions is %g minutes. Clients can reschedule or cancel only before %s WIB on the session day. If the session begins before that cutoff, the deadline is midnight at the start of that day. Administrators are not subject to the client change cutoff, but cannot double-book. Time changes must still pass applicable availability and booking checks. All booking times and deadlines use WIB (UTC+7).", st.MinLead.Hours(), st.Break.Minutes(), cutoff)),
		makeSource("attendance", "Session status and attendance / Status sesi dan kehadiran", "backend/internal/domain/booking/status.go", "New bookings start confirmed. A confirmed booking may become cancelled, attended or no_show. Attendance or no-show can only be marked once the session has started. Staff may correct attended to no_show, or no_show to attended. Cancelled sessions are not active confirmed appointments. The software does not define a refund amount in these status rules."),
		makeSource("waiting", "Session waiting list / Daftar tunggu", "backend/internal/app/waiting.go; backend/internal/app/admin_waiting.go", fmt.Sprintf("A waiting-list request records a client's service, optional psychologist, meeting type, location and preferred date range/time periods. The date range is at most 31 inclusive days. The earliest preferred date uses a lead time of at least %g hours. Joining does not reserve a slot or change an existing booking. An available session must still be booked and availability checked at confirmation. Waiting-list processing depends on the backend worker being enabled; this reference does not claim it is running. Morning is before 12:00, afternoon is 12:00–17:00 and evening is after 17:00 WIB.", max(st.MinLead, 24*time.Hour).Hours())),
		makeSource("priority", "Priority booking workflow / Alur pemesanan prioritas", "backend/internal/app/urgent_lifecycle.go; backend/internal/app/urgent_edit.go; backend/internal/app/urgent_meeting.go", "Priority booking is scheduled psychology care, not emergency care. Administrators review a request and assign a psychologist, service and available appointment. The assigned session can be edited only while the appointment is confirmed, the request is not completed or cancelled, and it is more than one hour before the currently assigned start time. The replacement slot must also meet the assignment's availability checks. In-person and online request workflows differ; check the request's current actions rather than assuming a meeting link or client arrival has been completed."),
		makeSource("accounts", "Accounts and verification / Akun dan verifikasi", "backend/internal/app/auth.go; backend/internal/domain/auth/signup.go", "Client registration requires a name, valid email, valid phone format, password, privacy agreement and valid residence details. Passwords require at least eight characters and at most 72 UTF-8 bytes. Email verification links expire after 24 hours; password reset links expire after one hour. A pending unverified account can request a new verification email; registering again does not overwrite its existing details. Account sessions last seven days. Phone format validation does not prove ownership of a phone number. The internal assistant requires administrator authentication. Only Super Admins can edit global booking rules, reminder settings and follow-up email templates or invite and disable administrators. Regular admins can view settings and manage day-to-day bookings. Admin invitations expire in 24 hours and let the recipient choose their own password. Disabling an admin revokes their active sessions."),
	}, nil
}

func systemMatches(query string, sources []store.KnowledgeSource) []store.KnowledgeSource {
	words := strings.FieldsFunc(strings.ToLower(query), func(r rune) bool { return r < 'a' || r > 'z' })
	stop := map[string]bool{"the": true, "what": true, "how": true, "does": true, "can": true, "are": true, "for": true, "and": true, "this": true, "that": true, "with": true, "our": true, "apa": true, "bagaimana": true, "yang": true, "dan": true, "untuk": true, "next": true}
	type hit struct {
		source store.KnowledgeSource
		score  int
	}
	hits := []hit{}
	for _, s := range sources {
		score := 0
		title := strings.ToLower(s.Title)
		text := strings.ToLower(s.Content)
		seen := map[string]bool{}
		for _, w := range words {
			if len(w) < 3 || stop[w] || seen[w] {
				continue
			}
			seen[w] = true
			if strings.Contains(title, w) {
				score += 3
			} else if strings.Contains(text, w) {
				score++
			}
		}
		if score > 0 {
			hits = append(hits, hit{s, score})
		}
	}
	// Stable ties keep the reviewed reference ordering.
	for i := 1; i < len(hits); i++ {
		for j := i; j > 0 && hits[j].score > hits[j-1].score; j-- {
			hits[j], hits[j-1] = hits[j-1], hits[j]
		}
	}
	out := []store.KnowledgeSource{}
	for _, h := range hits[:min(3, len(hits))] {
		out = append(out, h.source)
	}
	return out
}

var liveQuestion = regexp.MustCompile(`(?i)\b(today|tomorrow|yesterday|hari ini|besok|kemarin)\b|\b(show|check|find|list|lihat|cek|cari)\b.*\b(schedule|session|booking|appointment|jadwal|sesi)\b|\b(when is|what is)\b.*[’']s.*\b(schedule|session|booking|appointment)\b|\b(client|customer|klien|pelanggan)\b.*\b(schedule|session|booking|appointment|jadwal|sesi)\b|\b(does|do)\b.+\bhave\b.+\b(schedule|session|booking|appointment)\b`)

// Client lookup intent is recognized locally; these questions never reach the provider.
var privateIdentifier = regexp.MustCompile(`(?i)[a-z0-9._%+-]+@[a-z0-9.-]+|\+?[0-9][0-9 ()-]{7,}[0-9]|[0-9a-f]{8}-[0-9a-f]{4}-`)

func clientLookupQuestion(q string) bool {
	return questionsForPerson.MatchString(q) || liveQuestion.MatchString(q) || privateIdentifier.MatchString(q) || naturalSubject.MatchString(q) || naturalWhen.MatchString(q)
}

// KnowledgeClient is the minimum identity needed for explicit disambiguation.
type KnowledgeClient struct {
	Role  string `json:"role,omitempty"`
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

// KnowledgeClients is an admin-only local database search, independent of AI configuration.
func (a *App) KnowledgeClients(ctx context.Context, actor Actor, q string) ([]KnowledgeClient, error) {
	if !actor.IsAdmin() {
		return nil, ErrForbidden
	}
	q = strings.TrimSpace(q)
	if len(q) > 100 {
		return nil, ErrBadRequest
	}
	if len(q) < 2 {
		return []KnowledgeClient{}, nil
	}
	if !validKnowledgeText(q, 100) {
		return nil, ErrBadRequest
	}
	clients, err := a.SearchClients(ctx, actor, q)
	if err != nil {
		return nil, err
	}
	out := []KnowledgeClient{}
	for _, c := range clients {
		out = append(out, KnowledgeClient{ID: c.ID, Name: c.Name, Email: c.Email, Role: "client"})
	}
	return out, nil
}

// KnowledgeSchedule is a deterministic operational lookup, never AI-generated text.
type KnowledgeSchedule struct {
	Psychologist *KnowledgeClient    `json:"psychologist,omitempty"`
	Client       KnowledgeClient     `json:"client"`
	Date         string              `json:"date"`
	TimeZone     string              `json:"timeZone"`
	CheckedAt    time.Time           `json:"checkedAt"`
	Confirmed    int                 `json:"confirmed"`
	Bookings     []store.BookingView `json:"bookings"`
}

// KnowledgeClientSchedule reads one selected client's bookings in one WIB calendar day.
func (a *App) KnowledgeClientSchedule(ctx context.Context, actor Actor, id, date string) (KnowledgeSchedule, error) {
	out := KnowledgeSchedule{Bookings: []store.BookingView{}, TimeZone: "WIB (UTC+7)"}
	if !actor.IsAdmin() {
		return out, ErrForbidden
	}
	if !isUUID(id) {
		return out, ErrBadRequest
	}
	now := a.clock.Now()
	day := wib.StartOfDay(now)
	switch date {
	case "", "today":
	case "tomorrow":
		day = day.AddDate(0, 0, 1)
	default:
		var err error
		day, err = time.ParseInLocation(time.DateOnly, date, wib.Zone)
		if err != nil {
			return out, ErrBadRequest
		}
	}
	client, err := a.AdminClient(ctx, actor, id)
	if err != nil {
		return out, err
	}
	rows, err := a.store.ListBookings(ctx, store.BookingFilter{ClientID: id, From: day, To: day.AddDate(0, 0, 1)})
	if err != nil {
		return out, err
	}
	out.Client = KnowledgeClient{ID: client.ID, Name: client.Name, Email: client.Email, Role: "client"}
	out.Date = day.Format(time.DateOnly)
	out.CheckedAt = now
	out.Bookings = rows
	for _, b := range rows {
		if b.Status == "confirmed" {
			out.Confirmed++
		}
	}
	return out, nil
}

// KnowledgePsychologistSchedule returns one psychologist's daily bookings to admins only.
func (a *App) KnowledgePsychologistSchedule(ctx context.Context, actor Actor, id, date string) (KnowledgeSchedule, error) {
	out := KnowledgeSchedule{Bookings: []store.BookingView{}, TimeZone: "WIB (UTC+7)"}
	if !actor.IsAdmin() {
		return out, ErrForbidden
	}
	if !isUUID(id) {
		return out, ErrBadRequest
	}
	day, err := time.ParseInLocation(time.DateOnly, date, wib.Zone)
	if err != nil {
		return out, ErrBadRequest
	}
	p, err := a.Psychologist(ctx, id)
	if err != nil {
		return out, err
	}
	out.Psychologist = &KnowledgeClient{ID: p.ID, Name: p.Name, Role: "psychologist"}
	out.Date = date
	out.CheckedAt = a.clock.Now()
	out.Bookings, err = a.store.ListBookings(ctx, store.BookingFilter{PsychologistID: id, From: day, To: day.AddDate(0, 0, 1)})
	if err != nil {
		return out, err
	}
	for _, b := range out.Bookings {
		if b.Status == "confirmed" {
			out.Confirmed++
		}
	}
	return out, nil
}
