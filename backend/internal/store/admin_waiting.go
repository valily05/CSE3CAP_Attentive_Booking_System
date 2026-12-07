package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// AdminWaitingRequest contains the client and preferences displayed in the admin
// waiting list. The contact and id fields let the scheduler book straight from a
// waiting row; the rest feed the dashboard's waiting-list panel.
type AdminWaitingRequest struct {
	ID               string    `json:"id"`
	ClientID         string    `json:"clientId"`
	ClientName       string    `json:"clientName"`
	ClientEmail      string    `json:"clientEmail"`
	ClientPhone      string    `json:"clientPhone"`
	PsychologistID   string    `json:"psychologistId"`
	PsychologistName string    `json:"psychologistName"`
	ServiceID        string    `json:"serviceId"`
	ServiceName      string    `json:"serviceName"`
	Date             string    `json:"date"`
	DateEnd          string    `json:"dateEnd"`
	Periods          []string  `json:"periods"`
	SessionType      string    `json:"sessionType"`
	LocationID       string    `json:"locationId"`
	LocationName     string    `json:"locationName"`
	Status           string    `json:"status"`
	CreatedAt        time.Time `json:"createdAt"`
	UpdatedAt        time.Time `json:"updatedAt"`
}

// AdminWaitingRequests lists active, unexpired waiting-list preferences for a
// branch (empty = every branch), with the client's contact and ids so the
// scheduler can book straight from a row. An online request has no branch of
// its own, so it only appears when no branch is selected.
func (s *Store) AdminWaitingRequests(ctx context.Context, location, today string) ([]AdminWaitingRequest, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT w.id,c.id::text,c.name,c.email,c.phone,
			COALESCE(w.psychologist_id::text,''),COALESCE(p.name,''),
			w.service_id,sv.name,w.preferred_date::text,w.preferred_date_end::text,w.periods,w.session_type,
			COALESCE(w.location_id,''),COALESCE(l.name,''),w.status,w.created_at,w.updated_at
		FROM session_waiting_list w
		JOIN client c ON c.id = w.client_id
		LEFT JOIN psychologist p ON p.id = w.psychologist_id
		JOIN service sv ON sv.id = w.service_id
		LEFT JOIN location l ON l.id = w.location_id
		WHERE w.status = 'active'
		  AND w.preferred_date_end >= $2::text::date
		  AND ($1 = '' OR w.location_id = $1)
		ORDER BY w.created_at, w.id`, location, today)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (AdminWaitingRequest, error) {
		var r AdminWaitingRequest
		err := row.Scan(
			&r.ID, &r.ClientID, &r.ClientName, &r.ClientEmail, &r.ClientPhone,
			&r.PsychologistID, &r.PsychologistName, &r.ServiceID, &r.ServiceName,
			&r.Date, &r.DateEnd, &r.Periods, &r.SessionType, &r.LocationID, &r.LocationName,
			&r.Status, &r.CreatedAt, &r.UpdatedAt,
		)
		return r, err
	})
}
