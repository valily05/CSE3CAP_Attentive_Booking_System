package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"careconnect/internal/app"
	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

func (s *server) adminRoutes(mux *http.ServeMux) {
	admin := func(h http.HandlerFunc) http.HandlerFunc { return s.authed(h, "admin") }
	mux.HandleFunc("GET /api/admin/urgent-availability/{code}", admin(s.urgentAvailability))
	mux.HandleFunc("GET /api/admin/waiting-list", admin(s.adminWaitingRequests))
	mux.HandleFunc("GET /api/admin/attention", admin(s.adminAttention))
	mux.HandleFunc("GET /api/admin/bookings", admin(s.calendar))
	mux.HandleFunc("GET /api/admin/accounts", admin(s.adminAccounts))
	mux.HandleFunc("POST /api/admin/accounts/invite", admin(s.inviteAdmin))
	mux.HandleFunc("POST /api/admin/accounts/{id}/access", admin(s.setAdminAccess))
	mux.HandleFunc("GET /api/admin/messages", admin(s.adminMessages))
	mux.HandleFunc("POST /api/admin/messages/{id}/retry", admin(s.retryAdminMessage))
	mux.HandleFunc("GET /api/admin/psychologists/{id}/slots", admin(s.adminSlots))
	mux.HandleFunc("POST /api/admin/clients/{id}/activation", admin(s.inviteBookingClient))
	mux.HandleFunc("GET /api/admin/search", admin(s.adminSearch))
	mux.HandleFunc("GET /api/admin/knowledge/status", admin(s.knowledgeStatus))
	mux.HandleFunc("GET /api/admin/knowledge/conversations", admin(s.knowledgeConversations))
	mux.HandleFunc("POST /api/admin/knowledge/conversations", admin(s.createKnowledgeConversation))
	mux.HandleFunc("GET /api/admin/knowledge/conversations/{id}", admin(s.knowledgeConversation))
	mux.HandleFunc("PUT /api/admin/knowledge/conversations/{id}/pin", admin(s.pinKnowledgeConversation))
	mux.HandleFunc("POST /api/admin/knowledge/conversations/{id}/delete", admin(s.deleteKnowledgeConversation))
	mux.HandleFunc("GET /api/admin/knowledge/system", admin(s.systemKnowledge))
	mux.HandleFunc("GET /api/admin/knowledge/clients", admin(s.knowledgeClients))
	mux.HandleFunc("GET /api/admin/knowledge/client-schedule", admin(s.knowledgeClientSchedule))
	mux.HandleFunc("GET /api/admin/knowledge/documents", admin(s.knowledgeDocuments))
	mux.HandleFunc("GET /api/admin/knowledge/documents/{id}", admin(s.knowledgeDocument))
	mux.HandleFunc("POST /api/admin/knowledge/documents", admin(s.saveKnowledge))
	mux.HandleFunc("PUT /api/admin/knowledge/documents/{id}", admin(s.saveKnowledge))
	mux.HandleFunc("POST /api/admin/knowledge/documents/{id}/delete", admin(s.deleteKnowledge))
	mux.HandleFunc("PUT /api/admin/knowledge/conversations/{id}/feedback", admin(s.knowledgeFeedback))
	mux.HandleFunc("POST /api/admin/knowledge/ask", admin(s.askKnowledge))
	mux.HandleFunc("GET /api/admin/client-directory", admin(s.clientDirectory))
	mux.HandleFunc("GET /api/admin/client-directory/archived", admin(s.archivedClientDirectory))
	mux.HandleFunc("GET /api/admin/clients", admin(s.searchClients))
	mux.HandleFunc("POST /api/admin/clients", admin(s.createClient))
	mux.HandleFunc("GET /api/admin/follow-up-email-template", admin(s.getFollowUpEmailTemplate))
	mux.HandleFunc("PUT /api/admin/follow-up-email-template", admin(s.putFollowUpEmailTemplate))
	mux.HandleFunc("GET /api/admin/follow-up-email-preview", admin(s.followUpEmailPreview))
	mux.HandleFunc("POST /api/admin/follow-up-email-preview", admin(s.postFollowUpEmailPreview))
	mux.HandleFunc("GET /api/admin/clients/{id}", admin(s.getClient))
	mux.HandleFunc("PUT /api/admin/clients/{id}", admin(s.updateClient))
	mux.HandleFunc("POST /api/admin/clients/{id}/archive", admin(s.archiveClient))
	mux.HandleFunc("POST /api/admin/clients/{id}/restore", admin(s.restoreClient))
	mux.HandleFunc("GET /api/admin/psychologists/{psych}/hours", admin(s.getHours))
	mux.HandleFunc("PUT /api/admin/psychologists/{psych}/hours", admin(s.putHours))
	mux.HandleFunc("POST /api/admin/psychologists/{psych}/unavailability", admin(s.addUnavailability))
	mux.HandleFunc("GET /api/admin/settings", admin(s.getSettings))
	mux.HandleFunc("PUT /api/admin/settings", admin(s.putSettings))
	mux.HandleFunc("GET /api/admin/history", admin(s.history))
	mux.HandleFunc("GET /api/admin/reports", admin(s.report))
}

func (s *server) calendar(w http.ResponseWriter, r *http.Request) {
	f, err := bookingFilter(r)
	if err != nil {
		writeError(w, r, err)
		return
	}
	f.PsychologistID = r.URL.Query().Get("psychologist")
	bs, err := s.app.Calendar(r.Context(), actorFrom(r.Context()), f)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"bookings": bs})
}

func (s *server) searchClients(w http.ResponseWriter, r *http.Request) {
	cs, err := s.app.SearchClients(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("q"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"clients": cs})
}

func (s *server) createClient(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Email string `json:"email"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	id, err := s.app.AdminCreateClient(r.Context(), actorFrom(r.Context()), app.NewWalkInClient(in))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (s *server) getClient(w http.ResponseWriter, r *http.Request) {
	c, err := s.app.AdminClient(r.Context(), actorFrom(r.Context()), r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, c)
}

func (s *server) updateClient(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Email string `json:"email"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	res, err := s.app.AdminUpdateClient(r.Context(), actorFrom(r.Context()), r.PathValue("id"), app.ClientUpdate(in))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) archiveClient(w http.ResponseWriter, r *http.Request) {
	if err := s.app.AdminArchiveClient(r.Context(), actorFrom(r.Context()), r.PathValue("id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) restoreClient(w http.ResponseWriter, r *http.Request) {
	if err := s.app.AdminRestoreClient(r.Context(), actorFrom(r.Context()), r.PathValue("id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) getFollowUpEmailTemplate(w http.ResponseWriter, r *http.Request) {
	locale := r.URL.Query().Get("locale")
	if locale == "" {
		locale = "id"
	}
	body, err := s.app.AdminFollowUpEmailTemplate(r.Context(), actorFrom(r.Context()), locale)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, body)
}

func (s *server) putFollowUpEmailTemplate(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Locale  string `json:"locale"`
		Subject string `json:"subject"`
		Body    string `json:"body"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if in.Locale == "" {
		in.Locale = "id"
	}
	if err := s.app.AdminSaveFollowUpEmailTemplate(r.Context(), actorFrom(r.Context()), in.Locale, in.Subject, in.Body); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) followUpEmailPreview(w http.ResponseWriter, r *http.Request) {
	locale := r.URL.Query().Get("locale")
	if locale == "" {
		locale = "id"
	}
	body, err := s.app.AdminFollowUpEmailPreview(r.Context(), actorFrom(r.Context()), locale, "", "")
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, body)
}

func (s *server) postFollowUpEmailPreview(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Locale  string `json:"locale"`
		Subject string `json:"subject"`
		Body    string `json:"body"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if in.Locale == "" {
		in.Locale = "id"
	}
	body, err := s.app.AdminFollowUpEmailPreview(r.Context(), actorFrom(r.Context()), in.Locale, in.Subject, in.Body)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, body)
}

// settingsJSON is Settings in the units admins think in.
type settingsJSON struct {
	UrgentWaitWarningMinutes int `json:"urgentWaitWarningMinutes"`
	MinLeadMinutes           int `json:"minLeadMinutes"`
	ChangeCutoffMinute       int `json:"changeCutoffMinute"`
	BreakMinutes             int `json:"breakMinutes"`
	ReminderFirstMinutes     int `json:"reminderFirstMinutes"`
	ReminderSecondMinutes    int `json:"reminderSecondMinutes"`
	FollowUpDays             int `json:"followUpDays"`
	FollowUpCooldownDays     int `json:"followUpCooldownDays"`
}

const day = 24 * time.Hour

func (s *server) getSettings(w http.ResponseWriter, r *http.Request) {
	st, err := s.app.Settings(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, settingsJSON{
		UrgentWaitWarningMinutes: int(st.UrgentWaitWarning / time.Minute),
		MinLeadMinutes:           int(st.MinLead / time.Minute), ChangeCutoffMinute: int(st.ChangeCutoff / time.Minute),
		BreakMinutes: int(st.Break / time.Minute), ReminderFirstMinutes: int(st.ReminderFirst / time.Minute),
		ReminderSecondMinutes: int(st.ReminderSecond / time.Minute), FollowUpDays: int(st.FollowUpAfter / day),
		FollowUpCooldownDays: int(st.FollowUpCooldown / day),
	})
}

func (s *server) putSettings(w http.ResponseWriter, r *http.Request) {
	var in settingsJSON
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	m := func(n int) time.Duration { return time.Duration(n) * time.Minute }
	err := s.app.UpdateSettings(r.Context(), actorFrom(r.Context()), store.Settings{
		UrgentWaitWarning: m(in.UrgentWaitWarningMinutes), MinLead: m(in.MinLeadMinutes), ChangeCutoff: m(in.ChangeCutoffMinute), Break: m(in.BreakMinutes),
		ReminderFirst: m(in.ReminderFirstMinutes), ReminderSecond: m(in.ReminderSecondMinutes),
		FollowUpAfter: time.Duration(in.FollowUpDays) * day, FollowUpCooldown: time.Duration(in.FollowUpCooldownDays) * day,
	})
	if err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) history(w http.ResponseWriter, r *http.Request) {
	var h []store.HistoryEntry
	var err error
	if query := r.URL.Query().Get("q"); query != "" {
		h, err = s.app.SearchHistoryAtBranch(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("location"), query)
	} else {
		h, err = s.app.HistoryAtBranch(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("location"))
	}
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": h})
}

func (s *server) report(w http.ResponseWriter, r *http.Request) {
	start, err := time.ParseInLocation(time.DateOnly, r.URL.Query().Get("start"), wib.Zone)
	if err != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	rep, err := s.app.ReportAtBranch(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("period"), start, r.URL.Query().Get("location"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (s *server) clientDirectory(w http.ResponseWriter, r *http.Request) {
	items, err := s.app.ClientDirectory(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("q"), r.URL.Query().Get("location"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"clients": items})
}

func (s *server) archivedClientDirectory(w http.ResponseWriter, r *http.Request) {
	items, err := s.app.ArchivedClientDirectory(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("q"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"clients": items})
}

func (s *server) adminSearch(w http.ResponseWriter, r *http.Request) {
	results, err := s.app.AdminSearch(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("q"), r.URL.Query().Get("location"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"results": results})
}

func (s *server) adminSlots(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, err := time.ParseInLocation(time.DateOnly, q.Get("from"), wib.Zone)
	if err != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	days, err := strconv.Atoi(q.Get("days"))
	if err != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	out, err := s.app.AdminSlots(r.Context(), actorFrom(r.Context()), app.SlotQuery{PsychologistID: r.PathValue("id"), ServiceID: q.Get("service"), From: from, Days: days, Mode: q.Get("mode"), LocationID: q.Get("location")})
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"days": out})
}
func (s *server) inviteBookingClient(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Consent bool `json:"consent"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	if err := s.app.InviteBookingClient(r.Context(), actorFrom(r.Context()), r.PathValue("id"), in.Consent); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) adminMessages(w http.ResponseWriter, r *http.Request) {
	rows, err := s.app.AdminDeliveredMessages(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"messages": rows})
}

func (s *server) retryAdminMessage(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Confirm bool `json:"confirm"`
	}
	if err := decode(r, &in); err != nil || !in.Confirm {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	if err := s.app.AdminRetryDelivery(r.Context(), actorFrom(r.Context()), r.PathValue("id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
