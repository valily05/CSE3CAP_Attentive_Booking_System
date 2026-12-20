package app

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"careconnect/internal/domain/notify"
	"careconnect/internal/email"
	"careconnect/internal/store"
)

// RunReminders sends due session reminders (G09-6). The scheduler calls it
// every 15 minutes. Delivery is serialized and a failed provider call rolls back
// the sent marker so the next run can retry.
func (a *App) RunReminders(ctx context.Context) error {
	return a.runReminders(ctx, "", "")
}
func (a *App) runReminders(ctx context.Context, onlyBooking string, onlyKind notify.Kind) error {
	now := a.clock.Now()
	st, err := a.store.Settings(ctx)
	if err != nil {
		return err
	}
	cands, err := a.store.ReminderCandidates(ctx, now, now.Add(st.ReminderFirst))
	if err != nil {
		return err
	}
	var deliveryErrors []error
	matched := false
	for _, r := range notify.DueReminders(cands, now, notify.ReminderOffsets{First: st.ReminderFirst, Second: st.ReminderSecond}) {
		if onlyBooking != "" && (r.BookingID != onlyBooking || r.Kind != onlyKind) {
			continue
		}
		b, err := a.store.GetBooking(ctx, r.BookingID)
		if err != nil {
			return err
		}

		c, err := a.store.ClientContact(ctx, b.ClientID)
		if err != nil {
			return err
		}
		if strings.TrimSpace(c.Email) == "" {
			continue
		}
		d := a.bookingEmailData(b, firstName(c.Name))
		if b.Mode == "online" {
			d.Place = "Online — open My bookings for session details and contact our admin for joining instructions."
			if c.Locale == "id" {
				d.Place = "Online — buka Pemesanan saya untuk detail sesi dan hubungi admin untuk petunjuk bergabung."
			}
		}
		d.AttendLink = a.base + "/bookings?attend=" + url.QueryEscape(b.Code)
		matched = true
		err = a.store.DeliverMessage(ctx, store.Message{ClientID: b.ClientID, BookingID: b.ID, Kind: r.Kind, SentAt: now}, func() error { return a.sendJobEmail(ctx, c.Email, c.Locale, email.Reminder, d) })
		if err != nil && !errors.Is(err, store.ErrAlreadySent) {
			deliveryErrors = append(deliveryErrors, err)
		}
	}
	if onlyBooking != "" && !matched {
		return store.ErrNotChangeable
	}
	return errors.Join(deliveryErrors...)
}

// RunFollowUps sends one gentle check-in to clients who stopped coming
// (G09-8). The scheduler calls it once a day.
func (a *App) RunFollowUps(ctx context.Context) error {
	return a.runFollowUps(ctx, "")
}
func (a *App) runFollowUps(ctx context.Context, onlyClient string) error {
	now := a.clock.Now()
	st, err := a.store.Settings(ctx)
	if err != nil {
		return err
	}
	rules := notify.FollowUpRules{Inactivity: st.FollowUpAfter, Cooldown: st.FollowUpCooldown}
	rows, err := a.store.FollowUpCandidates(ctx, now)
	if err != nil {
		return err
	}
	matched := false
	for _, r := range rows {
		if onlyClient != "" && r.ClientID != onlyClient {
			continue
		}
		if !notify.FollowUpEligible(r.FollowUpCandidate, now, rules) {
			continue
		}

		token := url.QueryEscape(r.UnsubscribeToken)
		matched = true
		err = a.store.DeliverMessage(ctx, store.Message{ClientID: r.ClientID, Kind: notify.FollowUp, SentAt: now}, func() error {
			return a.sendJobEmail(ctx, r.Email, r.Locale, email.FollowUp, email.Data{
				FirstName:       r.FirstName,
				Link:            a.base + "/",
				SubscribeLink:   a.base + "/follow-up/opt-in?token=" + token,
				UnsubscribeLink: a.base + "/unsubscribe?token=" + token,
			})
		})
		if err != nil && !errors.Is(err, store.ErrAlreadySent) {
			return err
		}
	}
	if onlyClient != "" && !matched {
		return store.ErrNotChangeable
	}
	return nil
}

// Unsubscribe stops check-in emails. It needs no login (one click).
func (a *App) Unsubscribe(ctx context.Context, token string) error {
	if token == "" {
		return store.ErrNotFound
	}
	return a.store.Unsubscribe(ctx, token)
}

// FollowUpOptIn records consent from the check-in email (one click).
func (a *App) FollowUpOptIn(ctx context.Context, token string) error {
	if token == "" {
		return store.ErrNotFound
	}
	return a.store.FollowUpOptIn(ctx, token)
}

// sendJobEmail reports delivery failures so a failed job can retry without a sent marker.
func (a *App) sendJobEmail(ctx context.Context, to, locale string, kind email.Kind, data email.Data) error {
	var override email.Override
	if kind == email.FollowUp {
		var err error
		override, err = a.followUpEmailOverride(ctx, locale)
		if err != nil {
			return err
		}
	}
	message := email.Render(locale, kind, data, override)
	message.To = to
	return a.mail.Send(ctx, message)
}
