package store

import (
	"context"
	"strings"
	"time"
)

// KnowledgeRecord contains only the operational fields displayed in the admin UI.
type KnowledgeRecord struct {
	Href   string     `json:"href,omitempty"`
	ID     string     `json:"id"`
	Name   string     `json:"name"`
	Detail string     `json:"detail"`
	Code   string     `json:"code,omitempty"`
	Status string     `json:"status,omitempty"`
	Start  *time.Time `json:"start,omitempty"`
}

// KnowledgeRecords runs one predefined read-only query, never model-generated SQL.
// Clients are associated with a branch by booking history, not residence.
func (s *Store) KnowledgeRecords(ctx context.Context, operation, branch string, day time.Time, offset int, status string) ([]KnowledgeRecord, bool, error) {
	var query string
	args := []any{branch, offset}
	switch operation {
	case "branch_clients":
		query = `SELECT c.id::text,c.name,concat_ws(' · ',NULLIF(c.email,''),NULLIF(c.phone,'')),'','',NULL::timestamptz FROM client c WHERE (($2='archived' AND c.archived_at IS NOT NULL) OR ($2<>'archived' AND c.archived_at IS NULL)) ORDER BY lower(c.name),c.id LIMIT 21 OFFSET $1`
		args = []any{offset, status}
	case "branch_schedule":
		query = `SELECT b.id::text,c.name,p.name || ' · ' || s.name || ' · ' || COALESCE((SELECT bl.name FROM location bl WHERE bl.id=` + bookingBranchSQL + `),''),b.code,b.status,b.start_at FROM booking b JOIN client c ON c.id=b.client_id JOIN psychologist p ON p.id=b.psychologist_id JOIN service s ON s.id=b.service_id WHERE ($1='all' OR ` + bookingBranchSQL + `=$1 OR ($1='online' AND b.mode='online')) AND b.start_at >= $3 AND b.start_at < $4 AND ($5='' OR b.status=$5) ORDER BY b.start_at,b.id LIMIT 21 OFFSET $2`
		args = append(args, day, day.AddDate(0, 0, 1), status)
	case "priority_queue":
		args = append(args, strings.ToUpper(status))
		query = `SELECT u.id::text,u.customer_name,COALESCE(l.name,'Online'),u.booking_code,u.status,u.submitted_at FROM urgent_request u LEFT JOIN location l ON l.id=u.location_id WHERE ($1='all' OR u.location_id=$1 OR ($1='online' AND u.session_type='online')) AND (($3='' AND u.status NOT IN ('COMPLETED','CANCELLED') AND u.readiness<>'ready') OR $3='ALL' OR ($3='READY' AND u.readiness='ready') OR ($3<>'' AND u.status=$3)) ORDER BY u.submitted_at,u.id LIMIT 21 OFFSET $2`
	default:
		return nil, false, ErrNotFound
	}
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	out := []KnowledgeRecord{}
	for rows.Next() {
		var v KnowledgeRecord
		if err := rows.Scan(&v.ID, &v.Name, &v.Detail, &v.Code, &v.Status, &v.Start); err != nil {
			return nil, false, err
		}
		out = append(out, v)
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	more := len(out) > 20
	if more {
		out = out[:20]
	}
	return out, more, nil
}

// SaveKnowledgeFeedback accepts one rating per saved answer, only for its owner.
func (s *Store) SaveKnowledgeFeedback(ctx context.Context, owner, id string, index int, helpful bool, reason string) error {
	tag, err := s.pool.Exec(ctx, `INSERT INTO knowledge_feedback(conversation_id,message_index,helpful,reason) SELECT id,$3,$4,$5 FROM knowledge_conversation WHERE id::text=$2 AND owner_id=$1 AND jsonb_array_length(messages)>$3 ON CONFLICT(conversation_id,message_index) DO UPDATE SET helpful=EXCLUDED.helpful,reason=EXCLUDED.reason,updated_at=now()`, owner, id, index, helpful, reason)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// KnowledgePsychologist is the minimum identity for local schedule disambiguation.
type KnowledgePsychologist struct {
	ID   string
	Name string
}

// KnowledgePsychologists searches active profiles without sending names to a provider.
func (s *Store) KnowledgePsychologists(ctx context.Context, q string) ([]KnowledgePsychologist, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text,name FROM psychologist WHERE active AND strpos(lower(name),lower($1))>0 ORDER BY lower(name),id LIMIT 20`, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KnowledgePsychologist{}
	for rows.Next() {
		var p KnowledgePsychologist
		if err := rows.Scan(&p.ID, &p.Name); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// KnowledgeRecordCount counts the same read-only scope as a paginated chat list.
func (s *Store) KnowledgeRecordCount(ctx context.Context, operation, branch string, day time.Time, status string) (int, error) {
	var count int
	switch operation {
	case "branch_clients":
		err := s.pool.QueryRow(ctx, `SELECT count(*) FROM client c WHERE (($1='archived' AND c.archived_at IS NOT NULL) OR ($1<>'archived' AND c.archived_at IS NULL))`, status).Scan(&count)
		return count, err
	case "priority_queue":
		err := s.pool.QueryRow(ctx, `SELECT count(*) FROM urgent_request u WHERE ($1='all' OR u.location_id=$1 OR ($1='online' AND u.session_type='online')) AND (($2='' AND u.status NOT IN ('COMPLETED','CANCELLED') AND u.readiness<>'ready') OR $2='ALL' OR ($2='READY' AND u.readiness='ready') OR ($2<>'' AND u.status=$2))`, branch, strings.ToUpper(status)).Scan(&count)
		return count, err
	case "branch_schedule":
		err := s.pool.QueryRow(ctx, `SELECT count(*) FROM booking b WHERE ($1='all' OR `+bookingBranchSQL+`=$1 OR ($1='online' AND b.mode='online')) AND b.start_at >= $2 AND b.start_at < $3 AND ($4='' OR b.status=$4)`, branch, day, day.AddDate(0, 0, 1), status).Scan(&count)
		return count, err
	}
	return 0, ErrNotFound
}
