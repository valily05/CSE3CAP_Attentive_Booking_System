package store

import (
	"context"
	"time"
)

// AdminAttentionItem identifies a staff action associated with a booking or urgent request.
type AdminAttentionItem struct {
	Code           string     `json:"code"`
	ClientName     string     `json:"clientName"`
	Kind           string     `json:"kind"`
	Start          *time.Time `json:"start"`
	SubmittedAt    time.Time  `json:"submittedAt"`
	WaitingMinutes int        `json:"waitingMinutes"`
}

// AdminAttention summarizes urgent requests and sessions requiring staff attention.
type AdminAttention struct {
	Items              []AdminAttentionItem `json:"items"`
	Total              int                  `json:"total"`
	WaitWarningMinutes int                  `json:"waitWarningMinutes"`
}

// AdminAttention selects actionable urgent requests across the full branch data,
// not just the first page of the urgent queue. Confirmed appointments remain the
// source of truth for upcoming time and cancellation status.
func (s *Store) AdminAttention(ctx context.Context, location string, now time.Time, warning int) (AdminAttention, error) {
	out := AdminAttention{Items: []AdminAttentionItem{}, WaitWarningMinutes: warning}
	rows, err := s.pool.Query(ctx, `WITH candidates AS (
 SELECT u.booking_code,u.customer_name,b.start_at,u.submitted_at,
 CASE WHEN u.appointment_id IS NULL THEN 'waiting' WHEN u.session_type='onsite' THEN 'check_in' ELSE 'meeting_link' END AS kind,
 GREATEST(0,floor(extract(epoch FROM $2::timestamptz-u.submitted_at)/60))::int AS waiting_minutes
 FROM urgent_request u LEFT JOIN booking b ON b.id=u.appointment_id
 WHERE u.status NOT IN ('CANCELLED','COMPLETED') AND ($1='' OR u.location_id=$1)
 AND ((u.appointment_id IS NULL AND $3::int>0 AND u.submitted_at<=$2::timestamptz-($3::int*interval '1 minute'))
 OR (b.status='confirmed' AND b.end_at>$2::timestamptz AND
 ((u.session_type='online' AND u.meeting_link_sent_at IS NULL)
 OR (u.session_type='onsite' AND u.checked_in_at IS NULL AND b.start_at<=$2::timestamptz+interval '30 minutes')))))
 SELECT booking_code,customer_name,kind,start_at,submitted_at,waiting_minutes,count(*) OVER() FROM candidates
 ORDER BY CASE kind WHEN 'check_in' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,COALESCE(start_at,submitted_at),booking_code LIMIT 100`, location, now, warning)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var item AdminAttentionItem
		if err = rows.Scan(&item.Code, &item.ClientName, &item.Kind, &item.Start, &item.SubmittedAt, &item.WaitingMinutes, &out.Total); err != nil {
			return out, err
		}
		out.Items = append(out.Items, item)
	}
	return out, rows.Err()
}
