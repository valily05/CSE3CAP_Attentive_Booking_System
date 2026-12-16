package app

import (
	"context"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

// KnowledgeMetric is a deterministic dashboard number, not model-generated prose.
type KnowledgeMetric struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}

var helpQuestion = regexp.MustCompile(`(?i)\bwhat (?:dashboard data can you (?:read|see|access)|can you (?:do|see|access|view|read))\b|\bwhat is available\b`)
var contactQuestion = regexp.MustCompile(`(?i)(?:what is|show|find|check|lihat)\s+(.+?)(?:'s|’s)\s+(?:phone|email|contact|number|telepon)`)
var reportAnchor = regexp.MustCompile(`\b[0-9]{4}-[0-9]{2}(?:-[0-9]{2})?\b`)
var workspaceWords = regexp.MustCompile(`(?i)\b(dashboard|overview|bookings?|appointments?|schedules?|sessions?|jadwal|sesi|psychologists?|psikolog|waiting list|waitlist|daftar tunggu|reports?|analytics|statistics|laporan|payments?|invoices?|pembayaran|history|activity|logs|riwayat|settings|pengaturan|hours|working hours|opening hours|jam kerja|services?|layanan)\b`)
var readWords = regexp.MustCompile(`(?i)\b(show|view|see|find|search|lookup|look up|give|list|check|count|how many|what|which|current|today|tomorrow|tampilkan|lihat|cari|berapa|daftar|hari ini)\b`)
var procedureWords = regexp.MustCompile(`(?i)\b(policy|policies|procedure|workflow|rules|kebijakan|prosedur|aturan)\b|^how (do|does|to) (manage|reschedule|cancel|book)`)
var bookingCodeQuestion = regexp.MustCompile(`(?i)\bATT[-]?[A-Z0-9]{4}\b`)
var workspaceSearch = regexp.MustCompile(`(?i)^(?:please\s+)?(?:find|search|look up|lookup|cari)\s+(?:for\s+|about\s+)?`)
var hoursSubject = regexp.MustCompile(`(?i)(?:hours|jam kerja)\s+(?:for|of|untuk)\s+(.+?)(?:[?.!]|$)`)
var hoursPossessive = regexp.MustCompile(`(?i)(?:show|check|view|lihat)\s+(.+?)(?:'s|’s)\s+(?:working\s+)?hours`)

func workspaceQuestion(q string) bool {
	return contactQuestion.MatchString(q) || helpQuestion.MatchString(q) || !procedureWords.MatchString(q) && (workspaceWords.MatchString(q) && readWords.MatchString(q) || workspaceSearch.MatchString(q) || bookingCodeQuestion.MatchString(q))
}
func workspaceOperation(q string) string {
	q = strings.ToLower(q)
	if workspaceSearch.MatchString(q) && (strings.Contains(q, "dashboard") || strings.Contains(q, "workspace")) {
		return "search"
	}
	if contactQuestion.MatchString(q) {
		return "search"
	}
	if helpQuestion.MatchString(q) {
		return "help"
	}
	switch {
	case strings.Contains(q, "hours") || strings.Contains(q, "working hours") || strings.Contains(q, "opening hours") || strings.Contains(q, "jam kerja"):
		return "hours"
	case strings.Contains(q, "waiting list") || strings.Contains(q, "waitlist") || strings.Contains(q, "daftar tunggu"):
		return "waiting_list"
	case regexp.MustCompile(`\b(report|reports|analytics|statistics|laporan)\b`).MatchString(q):
		return "reports"
	case regexp.MustCompile(`\b(payment|payments|invoice|invoices|pembayaran)\b`).MatchString(q):
		return "payments"
	case regexp.MustCompile(`\b(history|activity|logs|riwayat)\b`).MatchString(q):
		return "activity"
	case strings.Contains(q, "settings") || strings.Contains(q, "pengaturan"):
		return "settings"
	case strings.Contains(q, "dashboard") || strings.Contains(q, "overview"):
		return "overview"
	case sessionWords.MatchString(q):
		return "schedule_records"
	case strings.Contains(q, "psychologist") || strings.Contains(q, "psikolog"):
		return "psychologists"
	case strings.Contains(q, "service") || strings.Contains(q, "layanan"):
		return "services"
	default:
		return "search"
	}
}
func (a *App) workspaceLookup(ctx context.Context, actor Actor, in KnowledgeInput) (KnowledgeAnswer, error) {
	out := KnowledgeAnswer{Kind: "client_operations"}
	if !actor.IsAdmin() {
		return out, ErrForbidden
	}
	op := in.Operation
	if op == "" {
		op = workspaceOperation(in.Question)
	}
	branch := in.Branch
	if branch == "" {
		branch = in.ContextBranch
	}
	if b := branchFromQuestion(in.Question); b != "" {
		branch = b
	}
	if branch == "" {
		branch = "all"
	}
	if !validWorkspaceOperation(op) || in.Offset < 0 || in.Offset > 10000 || in.Offset%20 != 0 {
		return out, ErrBadRequest
	}
	switch branch {
	case "all", "bsd", "jakarta", "malang", "online":
	default:
		return out, ErrBadRequest
	}
	if op == "schedule_records" {
		in.Operation = "branch_schedule"
		in.Branch = branch
		return a.operationLookup(ctx, actor, in)
	}
	v := &KnowledgeOperation{Operation: op, Branch: branch, Records: []store.KnowledgeRecord{}, Offset: in.Offset}
	out.Operation = v
	day := wib.StartOfDay(a.clock.Now())
	v.Date = day.Format(time.DateOnly)
	metric := func(key string, value any) { v.Metrics = append(v.Metrics, KnowledgeMetric{key, fmt.Sprint(value)}) }
	scope := branch
	if scope == "all" {
		scope = ""
	}
	page := func(path string) string {
		if scope != "" {
			return path + "?branch=" + url.QueryEscape(scope)
		}
		return path
	}
	paginate := func(rows []store.KnowledgeRecord) {
		if in.Offset >= len(rows) {
			return
		}
		v.More = len(rows) > in.Offset+20
		v.Records = rows[in.Offset:min(len(rows), in.Offset+20)]
	}
	switch op {
	case "help":
		v.Href = "/admin"
		for _, item := range []struct{ name, href, detail string }{{"Clients", "/admin/clients", "Shared client directory and contact search"}, {"Psychologists", "/admin/psychologists", "Profiles and branch assignments"}, {"Schedules", "/admin/schedules", "Daily bookings and psychologist schedules"}, {"Priority requests", "/admin/urgent-requests", "Request queue and progress"}, {"Session waiting list", "/admin/schedules#dashboard-waiting-title", "Active, unexpired requests"}, {"Reports", "/admin/reports", "Weekly/monthly session outcomes"}, {"Payments", "/admin/payments", "Payment-status records, not revenue calculations"}, {"Activity history", "/admin/logs", "Recent admin/booking activity"}, {"Settings", "/admin/settings", "Non-secret booking rules and reminder timing"}, {"Working hours", "/admin/hours", "Published weekly psychologist availability"}} {
			v.Records = append(v.Records, store.KnowledgeRecord{ID: item.href, Name: item.name, Detail: item.detail, Href: item.href})
		}
	case "psychologists", "payments", "services":
		path := map[string]string{"psychologists": "/admin/psychologists", "payments": "/admin/payments", "services": "/admin/psychologists"}[op]
		v.Href = page(path)
		var err error
		v.Records, v.More, err = a.store.KnowledgeWorkspaceRecords(ctx, op, branch, day, in.Offset)
		if err != nil {
			return out, err
		}
		if op == "psychologists" {
			c, err := a.store.KnowledgeDashboardCounts(ctx, branch, day)
			if err != nil {
				return out, err
			}
			metric("psychologists", c.Psychologists)
		}
	case "overview":
		v.Href = page("/admin")
		c, err := a.store.KnowledgeDashboardCounts(ctx, branch, day)
		if err != nil {
			return out, err
		}
		metric("clients", c.Clients)
		metric("psychologists", c.Psychologists)
		metric("today", c.Today)
		metric("completed", c.Completed)
		metric("pending", c.Pending)
	case "waiting_list":
		v.Href = page("/admin/schedules") + "#dashboard-waiting-title"
		rows, err := a.AdminWaitingRequests(ctx, actor, scope)
		if err != nil {
			return out, err
		}
		metric("waiting", len(rows))
		records := []store.KnowledgeRecord{}
		for _, r := range rows {
			records = append(records, store.KnowledgeRecord{ID: r.ID, Name: r.ClientName, Detail: r.ServiceName + " · " + r.PsychologistName + " · " + r.Date + " — " + r.DateEnd, Status: r.Status})
		}
		paginate(records)
	case "activity":
		v.Href = page("/admin/logs")
		rows, err := a.SearchHistoryAtBranch(ctx, actor, scope, "")
		if err != nil {
			return out, err
		}
		records := []store.KnowledgeRecord{}
		for i, r := range rows {
			at := r.At
			records = append(records, store.KnowledgeRecord{ID: fmt.Sprint(i), Name: r.Action, Detail: r.Actor, Code: r.Code, Start: &at})
		}
		paginate(records)
	case "settings":
		v.Href = "/admin/settings"
		s, err := a.Settings(ctx, actor)
		if err != nil {
			return out, err
		}
		metric("urgentWaitMinutes", int(s.UrgentWaitWarning/time.Minute))
		metric("followupCooldownDays", int(s.FollowUpCooldown/(24*time.Hour)))
		metric("leadMinutes", int(s.MinLead/time.Minute))
		metric("cutoffMinutes", int(s.ChangeCutoff/time.Minute))
		metric("breakMinutes", int(s.Break/time.Minute))
		metric("reminderFirstMinutes", int(s.ReminderFirst/time.Minute))
		metric("reminderSecondMinutes", int(s.ReminderSecond/time.Minute))
		metric("followupDays", int(s.FollowUpAfter/(24*time.Hour)))
	case "reports":
		v.Href = page("/admin/reports")
		start := time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, wib.Zone)
		period := in.Period
		if period == "" {
			period = "month"
		}
		if period != "week" && period != "month" {
			return out, ErrBadRequest
		}
		q := strings.ToLower(in.Question)
		if strings.Contains(q, "month") || strings.Contains(q, "bulan") {
			period = "month"
		}
		if (strings.Contains(q, "tomorrow") || strings.Contains(q, "today")) && !strings.Contains(q, "week") && !strings.Contains(q, "month") {
			v.Needs = "report_period"
			return out, nil
		}
		if strings.Contains(q, "week") || strings.Contains(q, "minggu") {
			period = "week"
			offset := (int(day.Weekday()) + 6) % 7
			start = day.AddDate(0, 0, -offset)
			if strings.Contains(q, "last") {
				start = start.AddDate(0, 0, -7)
			}
		} else if strings.Contains(q, "last month") {
			start = start.AddDate(0, -1, 0)
		}
		anchors := reportAnchor.FindAllString(q, -1)
		if len(anchors) > 1 || strings.Contains(q, "30 days") || strings.Contains(q, "between") {
			v.Needs = "report_period"
			return out, nil
		}
		if len(anchors) == 1 && in.LookupDate == "" {
			in.LookupDate = anchors[0]
			if len(in.LookupDate) == 7 {
				in.LookupDate += "-01"
			}
		}
		if in.LookupDate != "" {
			anchor, err := time.ParseInLocation(time.DateOnly, in.LookupDate, wib.Zone)
			if err != nil {
				return out, ErrBadRequest
			}
			if period == "month" {
				start = time.Date(anchor.Year(), anchor.Month(), 1, 0, 0, 0, 0, wib.Zone)
			} else {
				start = anchor
			}
		}
		r, err := a.ReportAtBranch(ctx, actor, period, start, scope)
		if err != nil {
			return out, err
		}
		v.Period = period
		v.Date = start.Format(time.DateOnly)
		reportQuery := url.Values{"period": {period}, "start": {v.Date}}
		if scope != "" {
			reportQuery.Set("branch", scope)
		}
		v.Href = "/admin/reports?" + reportQuery.Encode()
		v.Range = r.From.Format(time.DateOnly) + " — " + r.To.AddDate(0, 0, -1).Format(time.DateOnly)
		metric("sessions", r.Totals.Sessions)
		metric("attended", r.Totals.Attended)
		metric("noShows", r.Totals.NoShows)
		metric("cancelled", r.Totals.Cancellations)
		metric("noShowRate", fmt.Sprintf("%.1f%%", r.Totals.NoShowRate))
	case "hours":
		v.Href = page("/admin/hours")
		id := in.PsychologistID
		if id == "" {
			q := in.LookupQuery
			for _, re := range []*regexp.Regexp{hoursSubject, hoursPossessive} {
				if q == "" {
					m := re.FindStringSubmatch(in.Question)
					if len(m) > 1 {
						q = strings.TrimSpace(m[1])
					}
				}
			}
			if q == "" {
				v.Needs = "psychologist"
				return out, nil
			}
			matches, err := a.store.KnowledgePsychologists(ctx, q)
			if err != nil {
				return out, err
			}
			if len(matches) != 1 {
				v.Needs = "psychologist"
				return out, nil
			}
			id = matches[0].ID
		}
		if !isUUID(id) {
			return out, ErrBadRequest
		}
		p, err := a.Psychologist(ctx, id)
		if err != nil {
			return out, err
		}
		v.Href = "/admin/hours?psych=" + url.QueryEscape(id)
		rows, err := a.Hours(ctx, actor, id)
		if err != nil {
			return out, err
		}
		records := []store.KnowledgeRecord{}
		for i, r := range rows {
			records = append(records, store.KnowledgeRecord{ID: fmt.Sprintf("%s-%d", id, i), Name: p.Name, Detail: fmt.Sprintf("%s · %02d:%02d–%02d:%02d WIB · %s", r.Weekday, r.Start/60, r.Start%60, r.End/60, r.End%60, r.Mode)})
		}
		paginate(records)
	case "search":
		q := strings.TrimSpace(in.LookupQuery)
		if q == "" {
			if in.Operation == "search" && !workspaceSearch.MatchString(in.Question) && !bookingCodeQuestion.MatchString(in.Question) && !contactQuestion.MatchString(in.Question) {
				v.Needs = "search"
				return out, nil
			}
			q = strings.TrimSpace(workspaceSearch.ReplaceAllString(in.Question, ""))
			q = regexp.MustCompile(`(?i)^(?:dashboard|workspace|all records)\s+(?:for\s+)?`).ReplaceAllString(q, "")
		}
		if match := contactQuestion.FindStringSubmatch(in.Question); len(match) > 1 {
			q = strings.TrimSpace(match[1])
		}
		if code := bookingCodeQuestion.FindString(in.Question); code != "" {
			q = code
		}
		q = strings.TrimSpace(q)
		if len(q) < 2 || len(q) > 100 {
			return out, ErrBadRequest
		}
		v.Href = page("/admin")
		rows, err := a.AdminSearch(ctx, actor, q, scope)
		if err != nil {
			return out, err
		}
		records := []store.KnowledgeRecord{}
		for _, r := range rows {
			href := "/admin"
			switch r.Kind {
			case "client":
				href = "/admin/clients/" + url.PathEscape(r.ID)
			case "psychologist":
				href = "/admin/psychologists?search=" + url.QueryEscape(r.Title)
			case "booking":
				href = "/admin/schedules?date=" + url.QueryEscape(r.Date) + "&booking=" + url.QueryEscape(r.ID)
			case "urgent":
				href = "/admin/urgent-requests/" + url.PathEscape(r.ID)
			case "log":
				href = "/admin/logs"
			}
			records = append(records, store.KnowledgeRecord{ID: r.Kind + ":" + r.ID, Name: r.Title, Detail: r.Subtitle, Href: href, Status: r.Kind})
		}
		paginate(records)
	}
	return out, nil
}
func validWorkspaceOperation(op string) bool {
	switch op {
	case "schedule_records", "help", "overview", "psychologists", "waiting_list", "reports", "payments", "activity", "settings", "hours", "services", "search":
		return true
	}
	return false
}
