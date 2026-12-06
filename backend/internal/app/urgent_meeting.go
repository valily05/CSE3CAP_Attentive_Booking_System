package app

import (
	"context"
	"net/url"

	"careconnect/internal/email"
)

// SendUrgentMeetingLink records and sends the meeting link for an online urgent session.
func (a *App) SendUrgentMeetingLink(ctx context.Context, act Actor, code, link string) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "https" || u.Host != "meet.google.com" || u.User != nil || len(u.Path) < 2 || len(link) > 1000 || request.SessionType != "online" || request.Status != "CONFIRMED" || request.Workflow.AppointmentID == "" {
		return ErrBadRequest
	}
	b, err := a.store.GetBooking(ctx, request.Workflow.AppointmentID)
	if err != nil {
		return err
	}
	c, err := a.store.ClientContact(ctx, b.ClientID)
	if err != nil {
		return err
	}
	data := a.bookingEmailData(b, firstName(c.Name))
	data.Link = link
	message := email.Render(c.Locale, email.MeetingReady, data)
	message.To = c.Email
	if err = a.mail.Send(ctx, message); err != nil {
		return err
	}
	return a.store.UrgentEvent(ctx, code, "meeting-link", link, act.UserID)
}
