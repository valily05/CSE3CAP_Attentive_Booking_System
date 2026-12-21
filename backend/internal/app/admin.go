package app

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"careconnect/internal/domain/auth"
	"careconnect/internal/domain/reports"
	"careconnect/internal/email"
	"careconnect/internal/store"
)

func (a *App) requireAdmin(act Actor) error {
	if !act.IsAdmin() {
		return ErrForbidden
	}
	return nil
}

// NewWalkInClient is a client an admin adds, e.g. someone booking on WhatsApp.
type NewWalkInClient struct {
	Name, Phone, Email string
}

// AdminCreateClient adds a client without a login. After an attended session
// and the inactivity wait, they may receive the automatic service check-in.
func (a *App) AdminCreateClient(ctx context.Context, act Actor, c NewWalkInClient) (string, error) {
	if err := a.requireAdmin(act); err != nil {
		return "", err
	}
	c.Name, c.Email = strings.TrimSpace(c.Name), strings.TrimSpace(c.Email)
	switch {
	case c.Name == "":
		return "", auth.ErrNameRequired
	case c.Email != "":
		if _, err := mail.ParseAddress(c.Email); err != nil {
			return "", auth.ErrInvalidEmail
		}
	}
	if !auth.ValidPhone(c.Phone) {
		return "", auth.ErrInvalidPhone
	}
	return a.store.CreateWalkInClient(ctx, store.NewClient{Name: c.Name, Email: c.Email, Phone: auth.NormalizePhone(c.Phone)})
}

// SearchClients finds clients for the admin booking form.
func (a *App) SearchClients(ctx context.Context, act Actor, q string) ([]store.ClientSummary, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	if len(strings.TrimSpace(q)) < 2 {
		return []store.ClientSummary{}, nil
	}
	return a.store.SearchClients(ctx, strings.TrimSpace(q))
}

// Calendar lists every booking matching the admin's filters (G09-9).
func (a *App) Calendar(ctx context.Context, act Actor, f store.BookingFilter) ([]store.BookingView, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	f.AllClients = true
	return a.store.ListBookings(ctx, f)
}

// History is the admin change log.
func (a *App) History(ctx context.Context, act Actor) ([]store.HistoryEntry, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	return a.store.History(ctx, 200)
}

// Settings returns the admin settings.
func (a *App) Settings(ctx context.Context, act Actor) (store.Settings, error) {
	if err := a.requireAdmin(act); err != nil {
		return store.Settings{}, err
	}
	return a.store.Settings(ctx)
}

// UpdateSettings saves the admin settings.
func (a *App) UpdateSettings(ctx context.Context, act Actor, st store.Settings) error {
	if !act.IsSuperAdmin() {
		return ErrForbidden
	}
	return a.store.UpdateSettings(ctx, st, act.UserID)
}

// Report is G09-10: numbers only, never client names.
type Report struct {
	Heatmap        [7][24]int                `json:"heatmap"`
	From           time.Time                 `json:"from"`
	To             time.Time                 `json:"to"`
	Totals         reports.Totals            `json:"totals"`
	ByPsychologist map[string]reports.Totals `json:"byPsychologist"` // keyed by psychologist name
	ByPlace        map[string]reports.Totals `json:"byPlace"`        // location ID or "online"
	ByService      map[string]reports.Totals `json:"byService"`
}

// Report computes the numbers for a week or month starting at start.
func (a *App) Report(ctx context.Context, act Actor, period string, start time.Time) (Report, error) {
	return a.ReportAtBranch(ctx, act, period, start, "")
}

// ReportAtBranch aggregates session metrics for the selected reporting period and branch.
func (a *App) ReportAtBranch(ctx context.Context, act Actor, period string, start time.Time, location string) (Report, error) {
	if err := a.requireAdmin(act); err != nil {
		return Report{}, err
	}
	var end time.Time
	switch period {
	case "week":
		end = start.AddDate(0, 0, 7)
	case "month":
		end = start.AddDate(0, 1, 0)
	default:
		return Report{}, ErrBadRequest
	}
	rows, err := a.store.ReportRows(ctx, start, end)
	if err != nil {
		return Report{}, err
	}
	if location != "" {
		filtered := rows[:0]
		for _, row := range rows {
			if (location == "online" && row.Place == "online") || row.BranchID == location {
				filtered = append(filtered, row)
			}
		}
		rows = filtered
	}
	names, err := a.store.PsychologistNames(ctx)
	if err != nil {
		return Report{}, err
	}
	byPsych := map[string]reports.Totals{}
	for id, t := range reports.Breakdown(rows, reports.ByPsychologist) {
		byPsych[names[id]] = t
	}
	return Report{
		From: start, To: end, Totals: reports.Summarize(rows), ByPsychologist: byPsych, Heatmap: reports.Heatmap(rows),
		ByPlace: reports.Breakdown(rows, reports.ByPlace), ByService: reports.Breakdown(rows, reports.ByService),
	}, nil
}

// ClientDirectory lists clients visible in the selected branch.
func (a *App) ClientDirectory(ctx context.Context, act Actor, q, location string) ([]store.ClientRecord, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	return a.store.ClientDirectory(ctx, strings.TrimSpace(q), location)
}

// ArchivedClientDirectory lists archived client records for the admin restore view.
func (a *App) ArchivedClientDirectory(ctx context.Context, act Actor, q string) ([]store.ClientRecord, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	return a.store.ArchivedClientDirectory(ctx, strings.TrimSpace(q))
}

// ClientUpdate is an admin's edit of a client's contact details.
// Name and phone apply at once. A new email waits for the client to confirm a
// link, so a typo can never lock anybody out of their sign-in.
type ClientUpdate struct {
	Name, Phone, Email string
}

// ClientUpdateResult tells the UI whether the email is still pending.
type ClientUpdateResult struct {
	EmailPending bool `json:"emailPending"`
}

// AdminUpdateClient edits a client. The email is the sign-in credential, so a
// change issues a single-use link to the new address (and warns the old one)
// instead of applying immediately.
func (a *App) AdminUpdateClient(ctx context.Context, act Actor, id string, in ClientUpdate) (ClientUpdateResult, error) {
	if err := a.requireAdmin(act); err != nil {
		return ClientUpdateResult{}, err
	}
	in.Name, in.Email = strings.TrimSpace(in.Name), strings.TrimSpace(strings.ToLower(in.Email))
	switch {
	case in.Name == "":
		return ClientUpdateResult{}, auth.ErrNameRequired
	case in.Email != "":
		if !auth.ValidEmail(in.Email) {
			return ClientUpdateResult{}, auth.ErrInvalidEmail
		}
	}
	if !auth.ValidPhone(in.Phone) {
		return ClientUpdateResult{}, auth.ErrInvalidPhone
	}
	client, err := a.store.ClientByID(ctx, id)
	if err != nil {
		return ClientUpdateResult{}, err
	}
	if err = a.store.UpdateClientContact(ctx, id, in.Name, auth.NormalizePhone(in.Phone), act.UserID); err != nil {
		return ClientUpdateResult{}, err
	}
	if in.Email == "" || strings.EqualFold(in.Email, client.Email) {
		return ClientUpdateResult{}, nil
	}
	if err = a.issueEmailChange(ctx, act, client, in.Email); err != nil {
		return ClientUpdateResult{}, err
	}
	return ClientUpdateResult{EmailPending: true}, nil
}

// issueEmailChange posts a confirm link to the new address and a heads-up to the
// old one, so whoever owns the current address learns about the request.
func (a *App) issueEmailChange(ctx context.Context, act Actor, client store.ClientRecord, newEmail string) error {
	if exists, err := a.store.UserByEmail(ctx, newEmail); err == nil && exists.ID != "" {
		return store.ErrEmailTaken
	} else if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	contact, err := a.store.ClientContact(ctx, client.ID)
	if err != nil {
		return err
	}
	raw, hash, err := newToken()
	if err != nil {
		return err
	}
	if err = a.store.IssueAdminEmailChange(ctx, client.ID, newEmail, act.UserID, contact.Locale, hash); err != nil {
		return err
	}
	first := firstName(contact.Name)
	a.send(ctx, newEmail, contact.Locale, email.EmailChangeRequest, email.Data{
		FirstName: first,
		Link:      a.base + "/client-activation#" + raw,
		OldEmail:  client.Email,
		NewEmail:  newEmail,
	})
	if client.Email != "" {
		a.send(ctx, client.Email, contact.Locale, email.EmailChangeNotice, email.Data{
			FirstName: first,
			OldEmail:  client.Email,
			NewEmail:  newEmail,
		})
	}
	return nil
}

// AdminArchiveClient retires a client. Their bookings and history stay.
func (a *App) AdminArchiveClient(ctx context.Context, act Actor, id string) error {
	if err := a.requireAdmin(act); err != nil {
		return err
	}
	return a.store.ArchiveClient(ctx, id, act.UserID)
}

// AdminRestoreClient brings an archived client back.
func (a *App) AdminRestoreClient(ctx context.Context, act Actor, id string) error {
	if err := a.requireAdmin(act); err != nil {
		return err
	}
	return a.store.RestoreClient(ctx, id, act.UserID)
}

func normalizeEmailLocale(locale string) string {
	if locale == "en" {
		return "en"
	}
	return "id"
}

func (a *App) followUpEmailOverride(ctx context.Context, locale string) (email.Override, error) {
	locale = normalizeEmailLocale(locale)
	t, err := a.store.FollowUpEmailTemplateOverride(ctx, locale)
	if err != nil || t.Subject == "" {
		return email.Override{}, err
	}
	return email.Override{Subject: t.Subject, Body: t.Body}, nil
}

// AdminFollowUpEmailTemplate returns editable follow-up copy (stored or built-in default).
func (a *App) AdminFollowUpEmailTemplate(ctx context.Context, act Actor, locale string) (map[string]string, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	locale = normalizeEmailLocale(locale)
	if t, err := a.store.FollowUpEmailTemplateOverride(ctx, locale); err != nil {
		return nil, err
	} else if t.Subject != "" {
		return map[string]string{"subject": t.Subject, "body": t.Body}, nil
	}
	return map[string]string{
		"subject": email.SubjectTemplate(locale, email.FollowUp),
		"body":    email.Template(locale, email.FollowUp),
	}, nil
}

// AdminSaveFollowUpEmailTemplate stores follow-up copy for one locale.
func (a *App) AdminSaveFollowUpEmailTemplate(ctx context.Context, act Actor, locale, subject, body string) error {
	if !act.IsSuperAdmin() {
		return ErrForbidden
	}
	locale = normalizeEmailLocale(locale)
	if err := email.ValidateFollowUpTemplate(locale, subject, body); err != nil {
		return fmt.Errorf("%w", store.ErrInvalidSetting)
	}
	return a.store.SaveFollowUpEmailTemplate(ctx, store.FollowUpEmailTemplate{Locale: locale, Subject: subject, Body: body}, act.UserID)
}

// AdminFollowUpEmailPreview shows the check-in template with sample data only.
// When draftSubject and draftBody are both set, they are rendered as-is (for the admin editor).
func (a *App) AdminFollowUpEmailPreview(ctx context.Context, act Actor, locale, draftSubject, draftBody string) (map[string]string, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	locale = normalizeEmailLocale(locale)
	sample := "Adi"
	const sampleToken = "preview"
	token := url.QueryEscape(sampleToken)
	var ov email.Override
	if draftSubject != "" && draftBody != "" {
		ov = email.Override{Subject: draftSubject, Body: draftBody}
	} else {
		var err error
		ov, err = a.followUpEmailOverride(ctx, locale)
		if err != nil {
			return nil, err
		}
	}
	msg := email.Render(locale, email.FollowUp, email.Data{
		FirstName:       sample,
		SubscribeLink:   a.base + "/follow-up/opt-in?token=" + token,
		UnsubscribeLink: a.base + "/unsubscribe?token=" + token,
	}, ov)
	return map[string]string{"subject": msg.Subject, "text": msg.Text, "html": msg.HTML}, nil
}

// AdminClient reads one client for the edit dialog and the booking form.
func (a *App) AdminClient(ctx context.Context, act Actor, id string) (store.ClientRecord, error) {
	if err := a.requireAdmin(act); err != nil {
		return store.ClientRecord{}, err
	}
	return a.store.ClientByID(ctx, id)
}

// AdminSearch searches dashboard records without exposing them to other roles.
func (a *App) AdminSearch(ctx context.Context, act Actor, q, location string) ([]store.AdminSearchResult, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	q = strings.TrimSpace(q)
	if len(q) < 2 {
		return []store.AdminSearchResult{}, nil
	}
	return a.store.SearchAdmin(ctx, q, location)
}

// HistoryAtBranch returns booking activity for the selected branch.
func (a *App) HistoryAtBranch(ctx context.Context, act Actor, location string) ([]store.HistoryEntry, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	return a.store.HistoryAtBranch(ctx, 200, location)
}

// SearchHistoryAtBranch filters branch activity by the supplied search term.
func (a *App) SearchHistoryAtBranch(ctx context.Context, act Actor, location, query string) ([]store.HistoryEntry, error) {
	if err := a.requireAdmin(act); err != nil {
		return nil, err
	}
	return a.store.SearchHistoryAtBranch(ctx, 200, location, strings.TrimSpace(query))
}

// InviteBookingClient activates an existing client record without sharing a password.
func (a *App) InviteBookingClient(ctx context.Context, actor Actor, id string, consent bool) error {
	if err := a.requireAdmin(actor); err != nil {
		return err
	}
	if !consent {
		return ErrBadRequest
	}
	contact, err := a.store.ClientContact(ctx, id)
	if err != nil {
		return err
	}
	if !auth.ValidEmail(contact.Email) {
		return auth.ErrInvalidEmail
	}
	raw, hash, err := newToken()
	if err != nil {
		return err
	}
	if err = a.store.CreateClientAccountLink(ctx, id, contact.Email, "activate", actor.UserID, hash); err != nil {
		return err
	}
	msg := email.Render(contact.Locale, email.ClientAccess, email.Data{Link: a.base + "/client-activation#" + raw})
	msg.To = contact.Email
	return a.mail.Send(ctx, msg)
}

// AdminDeliveredMessages lists recent scheduled-email attempt metadata.
func (a *App) AdminDeliveredMessages(ctx context.Context, actor Actor) ([]store.DeliveredMessage, error) {
	if err := a.requireAdmin(actor); err != nil {
		return nil, err
	}
	rows, err := a.store.DeliveredMessages(ctx)
	for i := range rows {
		rows[i].CanRetry = rows[i].Status == "failed" && (rows[i].Attempts < 3 || a.clock.Now().Sub(rows[i].SentAt) > 24*time.Hour) && !a.clock.Now().Before(rows[i].SentAt.Add(time.Minute))
	}
	return rows, err
}

// AdminRetryDelivery retries only an existing failed, still-eligible scheduled email.
func (a *App) AdminRetryDelivery(ctx context.Context, actor Actor, id string) error {
	if err := a.requireAdmin(actor); err != nil {
		return err
	}
	if !isUUID(id) {
		return ErrBadRequest
	}
	m, err := a.store.DeliveryMessage(ctx, id)
	if err != nil {
		return err
	}
	if err = a.store.ClaimDeliveryRetry(ctx, id, actor.UserID, a.clock.Now()); err != nil {
		return err
	}
	if m.BookingID != "" {
		return a.runReminders(ctx, m.BookingID, m.Kind)
	}
	return a.runFollowUps(ctx, m.ClientID)
}
