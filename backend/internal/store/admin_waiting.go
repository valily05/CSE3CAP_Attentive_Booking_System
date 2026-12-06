package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// AdminWaitingRequest contains the client and preferences displayed in the admin waiting list.
type AdminWaitingRequest struct {
	ID               string    `json:"id"`
	ClientName       string    `json:"clientName"`
	PsychologistName string    `json:"psychologistName"`
	ServiceName      string    `json:"serviceName"`
	Date             string    `json:"date"`
	DateEnd          string    `json:"dateEnd"`
	Periods          []string  `json:"periods"`
	SessionType      string    `json:"sessionType"`
	LocationName     string    `json:"locationName"`
	CreatedAt        time.Time `json:"createdAt"`
}

// AdminWaitingRequests lists active, unexpired waiting-list preferences for a branch.
func (s *Store) AdminWaitingRequests(ctx context.Context, location, today string) ([]AdminWaitingRequest, error) {
	rows, err := s.pool.Query(ctx, `SELECT w.id,c.name,COALESCE(p.name,''),sv.name,w.preferred_date::text,w.preferred_date_end::text,w.periods,w.session_type,COALESCE(l.name,''),w.created_at FROM session_waiting_list w JOIN client c ON c.id=w.client_id LEFT JOIN psychologist p ON p.id=w.psychologist_id JOIN service sv ON sv.id=w.service_id LEFT JOIN location l ON l.id=w.location_id WHERE w.status='active' AND w.preferred_date_end >= $2::text::date AND ($1='' OR w.location_id=$1) ORDER BY w.created_at,w.id`, location, today)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (AdminWaitingRequest, error) {
		var r AdminWaitingRequest
		err := row.Scan(&r.ID, &r.ClientName, &r.PsychologistName, &r.ServiceName, &r.Date, &r.DateEnd, &r.Periods, &r.SessionType, &r.LocationName, &r.CreatedAt)
		return r, err
	})
}
