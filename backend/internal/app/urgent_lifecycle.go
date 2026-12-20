package app

import (
	"context"
	"errors"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"careconnect/internal/domain/auth"
	"careconnect/internal/domain/schedule"
	"careconnect/internal/domain/wib"
	"careconnect/internal/email"
	"careconnect/internal/store"
)

// UrgentAssignment contains the psychologist, service and appointment chosen for an urgent request.
type UrgentAssignment struct {
	PsychologistID string    `json:"psychologistId"`
	ServiceID      string    `json:"serviceId"`
	Channel        string    `json:"channel"`
	Start          time.Time `json:"start"`
}

// UrgentSessionEstimate is derived from the same psychologist schedules,
// time-off blocks, lead time, and live bookings used by the booking flow.
type UrgentSessionEstimate struct {
	Start     *time.Time `json:"estimatedSessionAt"`
	Scheduled bool       `json:"scheduled"`
	BusyToday bool       `json:"busyToday"`
	UpdatedAt time.Time  `json:"estimateUpdatedAt"`
}

// EstimateUrgentSession returns the earliest currently bookable time for an
// urgent request. In-person estimates are scoped to the requested branch;
// online estimates use psychologists who offer online sessions.
func (a *App) EstimateUrgentSession(ctx context.Context, request store.UrgentRequest) (UrgentSessionEstimate, error) {
	now := a.clock.Now()
	result := UrgentSessionEstimate{UpdatedAt: now}
	if request.Workflow.Start != nil {
		result.Start = request.Workflow.Start
		result.Scheduled = request.Workflow.AppointmentID != ""
		return result, nil
	}

	mode := "online"
	if request.SessionType == "onsite" {
		mode = "in_person"
	}
	filter := store.PsychologistFilter{Mode: mode}
	if mode == "in_person" {
		filter.LocationID = request.LocationID
	}
	psychologists, err := a.store.SearchPsychologists(ctx, filter)
	if err != nil {
		return result, err
	}
	catalog, err := a.store.Catalog(ctx)
	if err != nil {
		return result, err
	}
	services := make(map[string]store.Service, len(catalog.Services))
	for _, service := range catalog.Services {
		services[service.ID] = service
	}

	from := wib.StartOfDay(now)
	const estimateDays = 31
	today := from.Format(time.DateOnly)
	to := from.AddDate(0, 0, estimateDays)
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return result, err
	}
	var potentialToday, openToday int
	for _, psychologist := range psychologists {
		shortest := ""
		for _, serviceID := range psychologist.ServiceIDs {
			service, ok := services[serviceID]
			if ok && (shortest == "" || service.LengthMinutes < services[shortest].LengthMinutes) {
				shortest = serviceID
			}
		}
		if shortest == "" {
			continue
		}
		service := services[shortest]
		calendar, err := a.store.ScheduleRange(ctx, psychologist.ID, from, to, "")
		if err != nil {
			return result, err
		}
		hours := filterHours(calendar.Hours, mode, filter.LocationID)
		for i := 0; i < estimateDays; i++ {
			day := from.AddDate(0, 0, i)
			query := schedule.Query{Date: day, Hours: hours, Unavailable: calendar.Unavailable, Booked: calendar.Booked,
				Length: time.Duration(service.LengthMinutes) * time.Minute, Break: settings.Break, NotBefore: now.Add(settings.MinLead)}
			openSlots := schedule.OpenSlots(query)
			if len(openSlots) > 0 && (result.Start == nil || openSlots[0].Start.Before(*result.Start)) {
				start := openSlots[0].Start
				result.Start = &start
			}
			if day.Format(time.DateOnly) == today {
				potentialQuery := query
				potentialQuery.Booked = nil
				potentialToday += len(schedule.OpenSlots(potentialQuery))
				openToday += len(openSlots)
			}
		}
	}
	// A warning appears when at least three session openings exist today and
	// 25% or fewer remain. A day with no scheduled hours is not called busy.
	result.BusyToday = potentialToday >= 3 && openToday*4 <= potentialToday
	return result, nil
}

// UrgentDetail loads an urgent request and its workflow details for staff.
func (a *App) UrgentDetail(ctx context.Context, act Actor, code string) (store.UrgentRequest, error) {
	if !act.IsAdmin() {
		return store.UrgentRequest{}, ErrForbidden
	}
	if !urgentCode.MatchString(code) {
		return store.UrgentRequest{}, ErrBadRequest
	}
	return a.store.UrgentByCode(ctx, code)
}

// UrgentAction applies an authorized urgent-request workflow action.
func (a *App) UrgentAction(ctx context.Context, act Actor, code, action, value string, verified bool) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	switch action {
	case "meeting-joined":
		if request.SessionType != "online" || request.Workflow.MeetingLinkSentAt == nil {
			return ErrBadRequest
		}
	case "whatsapp-received":
		if request.WhatsAppNumber == "" && request.SessionType != "online" {
			return ErrBadRequest
		}
	case "slot-response":
		if (value != "yes" && value != "no") || request.Workflow.Start == nil || request.Status != "ASSIGNED" {
			return ErrBadRequest
		}
	case "cancel":
		if request.Workflow.Readiness == "ready" {
			return store.ErrNotChangeable
		}
		if request.Workflow.AppointmentID != "" {
			return a.Cancel(ctx, act, request.Workflow.AppointmentID, "")
		}
	case "link":
		if !verified || !isUUID(value) {
			return ErrBadRequest
		}
	case "check-in":
		if request.Workflow.AppointmentID == "" || request.Status != "CONFIRMED" {
			return store.ErrNotChangeable
		}
		if request.SessionType != "onsite" {
			return ErrBadRequest
		}
	case "readiness":
		if request.Workflow.PsychologistID == "" && value != "awaiting" {
			return ErrBadRequest
		}
	default:
		return ErrBadRequest
	}
	return a.store.UrgentEvent(ctx, code, action, value, act.UserID)
}

// UrgentQueue returns urgent requests filtered for the staff queue.
func (a *App) UrgentQueue(ctx context.Context, act Actor, query, status, mode, location, sort string, offset int) (map[string]any, error) {
	if !act.IsAdmin() {
		return nil, ErrForbidden
	}
	if len(query) > 254 || len(location) > 100 || (sort != "" && sort != "latest" && sort != "oldest") || offset < 0 || offset > 1000000 {
		return nil, ErrBadRequest
	}
	requests, counts, total, err := a.store.UrgentQueue(ctx, query, status, mode, location, sort, offset)
	if err != nil {
		return nil, err
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return nil, err
	}
	return map[string]any{"waitWarningMinutes": int(settings.UrgentWaitWarning / time.Minute), "requests": requests, "counts": counts, "remainingCodes": 10000 - total, "offset": offset, "hasMore": len(requests) == 200}, err
}

// UrgentActivity returns the recorded activity for an urgent request.
func (a *App) UrgentActivity(ctx context.Context, act Actor, code string) ([]map[string]any, error) {
	if _, err := a.UrgentDetail(ctx, act, code); err != nil {
		return nil, err
	}
	return a.store.UrgentActivity(ctx, code)
}

// UrgentRecent checks whether matching contact details belong to a recent urgent request.
func (a *App) UrgentRecent(ctx context.Context, request store.UrgentRequest) (bool, error) {
	return a.store.UrgentRecent(ctx, request)
}

// ClientUrgentRequests lists urgent requests associated with a client account.
func (a *App) ClientUrgentRequests(ctx context.Context, act Actor) ([]store.UrgentRequest, error) {
	if act.Role != "client" {
		return nil, ErrForbidden
	}
	return a.store.ClientUrgentRequests(ctx, act.ClientID)
}

// CompleteUrgent marks an urgent request completed through the authorized workflow.
func (a *App) CompleteUrgent(ctx context.Context, act Actor, code string) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	if request.Workflow.AppointmentID == "" {
		return ErrBadRequest
	}
	return a.MarkAttendance(ctx, act, request.Workflow.AppointmentID, "attended")
}

// UrgentGuest creates or links the guest identity for an urgent request.
func (a *App) UrgentGuest(ctx context.Context, act Actor, code string, verified bool) (string, error) {
	if _, err := a.UrgentDetail(ctx, act, code); err != nil {
		return "", err
	}
	if !verified {
		return "", ErrBadRequest
	}
	return a.store.UrgentGuest(ctx, code, act.UserID)
}

func (a *App) urgentPlace(ctx context.Context, request store.UrgentRequest, in UrgentAssignment) (BookInput, store.Service, error) {
	mode := "online"
	if request.SessionType == "onsite" {
		mode = "in_person"
	}
	place := BookInput{ClientID: request.Workflow.ClientID, PsychologistID: in.PsychologistID, ServiceID: in.ServiceID,
		Mode: mode, LocationID: request.LocationID, OnlineChannel: in.Channel, Start: in.Start}
	_, svc, err := a.checkPlace(ctx, place)
	if err != nil {
		return place, svc, err
	}
	if err = a.mustBeOpenSlot(ctx, place, svc, ""); err != nil {
		return place, svc, err
	}
	return place, svc, nil
}

// AssignUrgent records the proposed psychologist and appointment for an urgent request.
func (a *App) AssignUrgent(ctx context.Context, act Actor, code string, in UrgentAssignment) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	if _, _, err = a.urgentPlace(ctx, request, in); err != nil {
		return err
	}
	return a.store.AssignUrgent(ctx, code, in.PsychologistID, in.ServiceID, in.Channel, in.Start, act.UserID)
}

// ConfirmUrgent confirms the chosen urgent appointment.
func (a *App) ConfirmUrgent(ctx context.Context, act Actor, code string) (store.Created, error) {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return store.Created{}, err
	}
	if request.Workflow.AppointmentID != "" {
		return store.Created{ID: request.Workflow.AppointmentID, Code: code}, nil
	}
	if request.Workflow.ClientID == "" || request.Workflow.Start == nil || request.Status != "ASSIGNED" {
		return store.Created{}, ErrBadRequest
	}
	in := UrgentAssignment{PsychologistID: request.Workflow.PsychologistID, ServiceID: request.Workflow.ServiceID, Channel: request.Workflow.Channel, Start: *request.Workflow.Start}
	place, svc, err := a.urgentPlace(ctx, request, in)
	if err != nil {
		current, lookupErr := a.UrgentDetail(ctx, act, code)
		if lookupErr == nil && current.Workflow.AppointmentID != "" {
			return store.Created{ID: current.Workflow.AppointmentID, Code: code}, nil
		}
		return store.Created{}, err
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return store.Created{}, err
	}
	created, err := a.store.CreateBooking(ctx, store.NewBooking{ClientID: place.ClientID, PsychologistID: place.PsychologistID,
		ServiceID: place.ServiceID, Mode: schedule.Mode(place.Mode), OnlineChannel: place.OnlineChannel, LocationID: place.LocationID,
		Start: place.Start, End: place.Start.Add(time.Duration(svc.LengthMinutes) * time.Minute), Break: settings.Break, CreatedBy: act.UserID,
		UrgentID: request.ID, UrgentCode: code})
	if err != nil {
		return created, err
	}
	if created.Fresh {
		a.emailClient(ctx, created.ID, email.BookingConfirmed)
	}
	return created, nil
}

// BookUrgent confirms a selected slot once. An unlinked request receives a contact-only
// client record in the booking transaction; an existing account can be linked later.
func (a *App) BookUrgent(ctx context.Context, act Actor, code string, in UrgentAssignment) (store.Created, error) {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return store.Created{}, err
	}
	if request.Workflow.AppointmentID != "" {
		return store.Created{ID: request.Workflow.AppointmentID, Code: code}, nil
	}
	if request.Status == "CANCELLED" || request.Status == "COMPLETED" {
		return store.Created{}, store.ErrNotChangeable
	}
	place, svc, err := a.urgentPlace(ctx, request, in)
	if err != nil {
		current, lookupErr := a.UrgentDetail(ctx, act, code)
		if lookupErr == nil && current.Workflow.AppointmentID != "" {
			return store.Created{ID: current.Workflow.AppointmentID, Code: code}, nil
		}
		return store.Created{}, err
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return store.Created{}, err
	}
	created, err := a.store.CreateBooking(ctx, store.NewBooking{UrgentDirect: true, UrgentID: request.ID, UrgentCode: code, ClientID: place.ClientID, PsychologistID: place.PsychologistID, ServiceID: place.ServiceID, Mode: schedule.Mode(place.Mode), OnlineChannel: place.OnlineChannel, LocationID: place.LocationID, Start: place.Start, End: place.Start.Add(time.Duration(svc.LengthMinutes) * time.Minute), Break: settings.Break, CreatedBy: act.UserID})
	if err == nil && created.Fresh {
		a.emailClient(ctx, created.ID, email.BookingConfirmed)
	}
	return created, err
}

// UrgentRecovery issues a recovery link for an urgent request.
func (a *App) UrgentRecovery(ctx context.Context, code, address, locale string) error {
	if !urgentCode.MatchString(code) {
		return ErrBadRequest
	}
	parsed, err := mail.ParseAddress(address)
	if err != nil || parsed.Address != address {
		return ErrBadRequest
	}
	token, hash, err := newToken()
	if err != nil {
		return err
	}
	err = a.store.CreateUrgentRecovery(ctx, code, address, hash)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	a.send(ctx, address, locale, email.UrgentRecovery, email.Data{Code: code, Link: a.base + "/urgent-recovery#" + token})
	return nil
}

// RedeemUrgentRecovery validates and consumes an urgent-request recovery token.
func (a *App) RedeemUrgentRecovery(ctx context.Context, token string) (store.UrgentRequest, string, error) {
	if !urgentToken.MatchString(token) {
		return store.UrgentRequest{}, "", store.ErrNotFound
	}
	owner, hash, err := newToken()
	if err != nil {
		return store.UrgentRequest{}, "", err
	}
	if err = a.store.RedeemUrgentRecovery(ctx, HashToken(token), hash); err != nil {
		return store.UrgentRequest{}, "", err
	}
	request, err := a.store.UrgentReceipt(ctx, hash)
	return request, owner, err
}

// UrgentArrival records the customer's reported arrival intention.
func (a *App) UrgentArrival(ctx context.Context, token, choice string) error {
	if !urgentToken.MatchString(token) {
		return ErrBadRequest
	}
	return a.store.UrgentArrival(ctx, HashToken(token), choice)
}

// InviteUrgentClient sends an account invitation after staff record the client's consent.
func (a *App) InviteUrgentClient(ctx context.Context, act Actor, code, address, purpose, locale string, consent bool) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	if !consent || request.Workflow.ClientID == "" || (purpose != "activate" && purpose != "change_email") {
		return ErrBadRequest
	}
	if purpose == "activate" {
		contact, err := a.store.ClientContact(ctx, request.Workflow.ClientID)
		if err != nil {
			return err
		}
		address = contact.Email
	}
	parsed, err := mail.ParseAddress(address)
	if err != nil || parsed.Address != address {
		return ErrBadRequest
	}
	raw, hash, err := newToken()
	if err != nil {
		return err
	}
	if err = a.store.CreateClientAccountLink(ctx, request.Workflow.ClientID, address, purpose, act.UserID, hash); err != nil {
		return err
	}
	a.send(ctx, address, locale, email.ClientAccess, email.Data{Link: a.base + "/client-activation#" + raw})
	return nil
}

// ActivateUrgentClient redeems an invitation to activate a client account.
func (a *App) ActivateUrgentClient(ctx context.Context, token, password string) error {
	if !urgentToken.MatchString(token) {
		return ErrBadRequest
	}
	var hash string
	var err error
	if password != "" {
		if !auth.ValidPassword(password) {
			return auth.ErrWeakPassword
		}
		hash, err = auth.HashPassword(password)
		if err != nil {
			return err
		}
	}
	return a.store.RedeemClientAccountLink(ctx, HashToken(token), hash)
}

// ClientAccountPurpose identifies the action authorized by an account-link token.
func (a *App) ClientAccountPurpose(ctx context.Context, token string) (string, error) {
	if !urgentToken.MatchString(token) {
		return "", ErrBadRequest
	}
	return a.store.ClientAccountPurpose(ctx, HashToken(token))
}

// UrgentLocation updates the contact and map details for an urgent-session location.
func (a *App) UrgentLocation(ctx context.Context, act Actor, id, address, maps string, verified bool) error {
	if !act.IsAdmin() {
		return ErrForbidden
	}
	if !verified || len(address) > 1000 || len(maps) > 2000 {
		return ErrBadRequest
	}
	if maps != "" {
		parsed, err := url.Parse(maps)
		if err != nil || parsed.Scheme != "https" || parsed.User != nil || (parsed.Host != "www.google.com" && parsed.Host != "maps.google.com" && parsed.Host != "maps.app.goo.gl") {
			return ErrBadRequest
		}
	}
	return a.store.SetUrgentLocation(ctx, id, strings.TrimSpace(address), maps, act.UserID)
}
