package app

import (
	"context"
	"time"

	"careconnect/internal/domain/schedule"
	"careconnect/internal/domain/wib"
	"careconnect/internal/email"
	"careconnect/internal/store"
)

// EditUrgentAssignment changes a booked urgent session within the assignment edit deadline.
func (a *App) EditUrgentAssignment(ctx context.Context, act Actor, code string, in UrgentAssignment) error {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return err
	}
	if request.Workflow.AppointmentID == "" || request.Status == "COMPLETED" || request.Status == "CANCELLED" {
		return store.ErrNotChangeable
	}
	current, err := a.store.GetBooking(ctx, request.Workflow.AppointmentID)
	if err != nil {
		return err
	}
	if current.Status != "confirmed" || !a.clock.Now().Before(current.Start.Add(-time.Hour)) {
		return store.ErrNotChangeable
	}
	mode := "online"
	if request.SessionType == "onsite" {
		mode = "in_person"
	}
	place := BookInput{ClientID: current.ClientID, PsychologistID: in.PsychologistID, ServiceID: in.ServiceID, Mode: mode, LocationID: request.LocationID, OnlineChannel: in.Channel, Start: in.Start}
	_, svc, err := a.checkPlace(ctx, place)
	if err != nil {
		return err
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return err
	}
	day := wib.StartOfDay(in.Start)
	data, err := a.store.ScheduleRange(ctx, in.PsychologistID, day, day.AddDate(0, 0, 1), current.ID)
	if err != nil {
		return err
	}
	open := schedule.OpenSlots(schedule.Query{Date: in.Start, Hours: filterHours(data.Hours, mode, request.LocationID), Unavailable: data.Unavailable, Booked: data.Booked, Length: time.Duration(svc.LengthMinutes) * time.Minute, Break: settings.Break, NotBefore: a.clock.Now().Add(time.Hour)})
	found := false
	for _, slot := range open {
		if slot.Start.Equal(in.Start) {
			found = true
			break
		}
	}
	if !found {
		return ErrSlotUnavailable
	}
	err = a.store.EditUrgentBooking(ctx, code, current.ID, store.NewBooking{PsychologistID: in.PsychologistID, ServiceID: in.ServiceID, OnlineChannel: in.Channel, Start: in.Start, End: in.Start.Add(time.Duration(svc.LengthMinutes) * time.Minute), Break: settings.Break, CreatedBy: act.UserID}, a.clock.Now())
	if err == nil {
		a.refreshWaiting(ctx)
		a.emailClient(ctx, current.ID, email.BookingChanged)
		a.emailPsychologist(ctx, current.ID)
	}
	return err
}
