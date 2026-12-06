package app

import (
	"context"
	"sort"
	"time"

	"careconnect/internal/domain/schedule"
	"careconnect/internal/domain/wib"
	"careconnect/internal/store"
)

// UrgentOpenSlot describes an available psychologist, service and appointment time.
type UrgentOpenSlot struct {
	Start            time.Time `json:"start"`
	End              time.Time `json:"end"`
	PsychologistID   string    `json:"psychologistId"`
	PsychologistName string    `json:"psychologistName"`
	ServiceID        string    `json:"serviceId"`
	ServiceName      string    `json:"serviceName"`
	Channels         []string  `json:"channels"`
}

// UrgentAvailability uses the same hours, blocks, break and lead-time rules as assignment.
// Fetch one schedule per psychologist rather than repeating it for every service.
func (a *App) UrgentAvailability(ctx context.Context, act Actor, code string, from time.Time, psychologistID, serviceID string) ([]UrgentOpenSlot, error) {
	request, err := a.UrgentDetail(ctx, act, code)
	if err != nil {
		return nil, err
	}
	start := wib.StartOfDay(from)
	if start.Before(wib.StartOfDay(a.clock.Now())) {
		return nil, ErrBadRequest
	}
	end := start.AddDate(0, 0, 7)
	mode := "online"
	location := ""
	if request.SessionType == "onsite" {
		mode = "in_person"
		location = request.LocationID
	}
	psychs, err := a.store.SearchPsychologists(ctx, store.PsychologistFilter{Mode: mode, LocationID: location})
	if err != nil {
		return nil, err
	}
	catalog, err := a.store.Catalog(ctx)
	if err != nil {
		return nil, err
	}
	services := map[string]store.Service{}
	for _, s := range catalog.Services {
		services[s.ID] = s
	}
	settings, err := a.store.Settings(ctx)
	if err != nil {
		return nil, err
	}
	now := a.clock.Now()
	notBefore := now.Add(settings.MinLead)
	if request.Workflow.AppointmentID != "" {
		notBefore = now.Add(time.Hour)
	}
	out := []UrgentOpenSlot{}
	seen := map[string]bool{}
	for _, p := range psychs {
		if psychologistID != "" && p.ID != psychologistID {
			continue
		}
		data, err := a.store.ScheduleRange(ctx, p.ID, start, end, request.Workflow.AppointmentID)
		if err != nil {
			return nil, err
		}
		hours := filterHours(data.Hours, mode, location)
		channels := []string{}
		for _, value := range p.SessionTypes {
			if value != "in_person" {
				channels = append(channels, value)
			}
		}
		for _, id := range p.ServiceIDs {
			if serviceID != "" && id != serviceID {
				continue
			}
			service, ok := services[id]
			if !ok {
				continue
			}
			for day := start; day.Before(end); day = day.AddDate(0, 0, 1) {
				slots := schedule.OpenSlots(schedule.Query{Date: day, Hours: hours, Unavailable: data.Unavailable, Booked: data.Booked, Length: time.Duration(service.LengthMinutes) * time.Minute, Break: settings.Break, NotBefore: notBefore})
				for _, slot := range slots {
					key := p.ID + ":" + id + ":" + slot.Start.Format(time.RFC3339Nano)
					if seen[key] {
						continue
					}
					seen[key] = true
					out = append(out, UrgentOpenSlot{Start: slot.Start, End: slot.End, PsychologistID: p.ID, PsychologistName: p.Name, ServiceID: id, ServiceName: service.Name, Channels: channels})
				}
			}
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if !a.Start.Equal(b.Start) {
			return a.Start.Before(b.Start)
		}
		if a.PsychologistName != b.PsychologistName {
			return a.PsychologistName < b.PsychologistName
		}
		if a.ServiceName != b.ServiceName {
			return a.ServiceName < b.ServiceName
		}
		if a.PsychologistID != b.PsychologistID {
			return a.PsychologistID < b.PsychologistID
		}
		return a.ServiceID < b.ServiceID
	})
	return out, nil
}
