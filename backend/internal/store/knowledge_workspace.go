package store

import (
	"context"
	"time"
)

// KnowledgeCounts contains only dashboard aggregate counts, never secrets.
type KnowledgeCounts struct{ Clients, Psychologists, Today, Completed, Pending int }

// KnowledgeDashboardCounts shares booking branch semantics with the calendar.
func (s *Store) KnowledgeDashboardCounts(ctx context.Context, branch string, day time.Time) (KnowledgeCounts, error) {
	var c KnowledgeCounts
	err := s.pool.QueryRow(ctx, `SELECT
 (SELECT count(*) FROM client WHERE archived_at IS NULL),
 (SELECT count(*) FROM psychologist p WHERE p.active AND ($1='all' OR ($1='online' AND p.session_types && ARRAY['video','voice','chat']::text[]) OR EXISTS(SELECT 1 FROM psychologist_location pl WHERE pl.psychologist_id=p.id AND pl.location_id=$1))),
 (SELECT count(*) FROM booking b WHERE b.start_at >= $2 AND b.start_at < $3 AND b.status IN ('confirmed','attended','no_show') AND ($1='all' OR `+bookingBranchSQL+`=$1 OR ($1='online' AND b.mode='online'))),
 (SELECT count(*) FROM booking b WHERE b.start_at >= $2 AND b.start_at < $3 AND b.status='attended' AND ($1='all' OR `+bookingBranchSQL+`=$1 OR ($1='online' AND b.mode='online'))),
 (SELECT count(*) FROM urgent_request u WHERE u.status='PENDING' AND ($1='all' OR u.location_id=$1 OR ($1='online' AND u.session_type='online')))
 `, branch, day, day.AddDate(0, 0, 1)).Scan(&c.Clients, &c.Psychologists, &c.Today, &c.Completed, &c.Pending)
	return c, err
}

// KnowledgeWorkspaceRecords exposes fixed admin list fields, no generated SQL.
func (s *Store) KnowledgeWorkspaceRecords(ctx context.Context, operation, branch string, day time.Time, offset int) ([]KnowledgeRecord, bool, error) {
	var sql string
	args := []any{branch, offset}
	switch operation {
	case "psychologists":
		sql = `SELECT p.id::text,p.name,concat_ws(' · ',NULLIF(p.title,''),NULLIF(p.specialty,''),NULLIF((SELECT string_agg(l.name,', ' ORDER BY l.name) FROM psychologist_location pl JOIN location l ON l.id=pl.location_id WHERE pl.psychologist_id=p.id),'')),'','',NULL::timestamptz FROM psychologist p WHERE active AND ($1='all' OR ($1='online' AND p.session_types && ARRAY['video','voice','chat']::text[]) OR EXISTS(SELECT 1 FROM psychologist_location pl WHERE pl.psychologist_id=p.id AND pl.location_id=$1)) ORDER BY lower(p.name),p.id LIMIT 21 OFFSET $2`
	case "payments":
		sql = `SELECT b.id::text,c.name,p.name || ' · ' || s.name,b.code,b.status,b.start_at FROM booking b JOIN client c ON c.id=b.client_id JOIN psychologist p ON p.id=b.psychologist_id JOIN service s ON s.id=b.service_id WHERE b.status IN ('waiting_payment','paid_late','expired') AND b.start_at >= $3 AND b.start_at < $4 AND ($1='all' OR ` + bookingBranchSQL + `=$1 OR ($1='online' AND b.mode='online')) ORDER BY b.start_at DESC,b.id LIMIT 21 OFFSET $2`
		args = append(args, day.AddDate(0, 0, -90), day.AddDate(0, 0, 1))
	case "services":
		sql = `SELECT s.id,s.name,s.length_minutes::text || ' min · ' || s.age_group,'','',NULL::timestamptz FROM service s WHERE s.active AND ($1='all' OR EXISTS(SELECT 1 FROM psychologist_service ps JOIN psychologist_location pl ON pl.psychologist_id=ps.psychologist_id WHERE ps.service_id=s.id AND pl.location_id=$1)) ORDER BY s.name,s.id LIMIT 21 OFFSET $2`
	default:
		return nil, false, ErrNotFound
	}
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	out := []KnowledgeRecord{}
	for rows.Next() {
		var r KnowledgeRecord
		if err := rows.Scan(&r.ID, &r.Name, &r.Detail, &r.Code, &r.Status, &r.Start); err != nil {
			return nil, false, err
		}
		out = append(out, r)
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
