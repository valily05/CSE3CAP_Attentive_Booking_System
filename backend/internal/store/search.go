package store

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// AdminSearchResult is a small, role-protected dashboard search hit.
type AdminSearchResult struct {
	Kind     string `json:"kind"`
	ID       string `json:"id"`
	Title    string `json:"title"`
	Subtitle string `json:"subtitle"`
	Date     string `json:"date,omitempty"`
}

// SearchAdmin searches the records available throughout the admin workspace.
func (s *Store) SearchAdmin(ctx context.Context, query, location string) ([]AdminSearchResult, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return []AdminSearchResult{}, nil
	}
	pattern := "%" + query + "%"
	searches := []struct {
		kind string
		sql  string
	}{
		{"client", `SELECT c.id::text,c.name,concat_ws(' · ',NULLIF(c.email,''),NULLIF(c.phone,'')),''::text
			FROM client c WHERE (c.name ILIKE $1 OR c.email ILIKE $1 OR c.phone ILIKE $1)
			ORDER BY c.name LIMIT 5`},
		{"psychologist", `SELECT p.id::text,p.name,concat_ws(' · ',NULLIF(p.title,''),NULLIF(p.specialty,'')),''::text
			FROM psychologist p WHERE p.active AND (p.name ILIKE $1 OR p.title ILIKE $1 OR p.specialty ILIKE $1 OR p.directory_metadata::text ILIKE $1)
			AND ($2='' OR EXISTS(SELECT 1 FROM psychologist_location pl WHERE pl.psychologist_id=p.id AND pl.location_id=$2))
			ORDER BY p.name LIMIT 5`},
		{"booking", `SELECT b.id::text,b.code,
			concat_ws(' · ',c.name,p.name,sv.name,b.status,COALESCE(l.name,'Online'),to_char(b.start_at AT TIME ZONE 'Asia/Jakarta','DD Mon YYYY')),
			to_char(b.start_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD')
			FROM booking b JOIN client c ON c.id=b.client_id JOIN psychologist p ON p.id=b.psychologist_id
			JOIN service sv ON sv.id=b.service_id LEFT JOIN location l ON l.id=b.location_id
			WHERE (b.code ILIKE $1 OR c.name ILIKE $1 OR c.email ILIKE $1 OR c.phone ILIKE $1 OR p.name ILIKE $1 OR sv.name ILIKE $1 OR b.status ILIKE $1 OR COALESCE(l.name,'Online') ILIKE $1)
			AND ($2='' OR ` + bookingBranchSQL + `=$2 OR ($2='online' AND b.mode='online'))
			ORDER BY b.start_at DESC LIMIT 5`},
		{"urgent", `SELECT u.booking_code,u.booking_code,concat_ws(' · ',u.customer_name,u.status,COALESCE(l.name,u.session_type)),''::text
			FROM urgent_request u LEFT JOIN location l ON l.id=u.location_id
			WHERE (u.booking_code ILIKE $1 OR u.customer_name ILIKE $1 OR u.email ILIKE $1 OR COALESCE(u.whatsapp_number,'') ILIKE $1 OR u.status ILIKE $1 OR COALESCE(l.name,u.session_type) ILIKE $1)
			AND ($2='' OR u.location_id=$2)
			ORDER BY u.created_at DESC LIMIT 5`},
		{"service", `SELECT sv.id,sv.name,concat(sv.length_minutes,' min · ',sv.age_group),''::text
			FROM service sv WHERE sv.active AND (sv.name ILIKE $1 OR sv.age_group ILIKE $1 OR sv.id ILIKE $1)
			AND ($2='' OR EXISTS(SELECT 1 FROM psychologist_service ps JOIN psychologist_location pl ON pl.psychologist_id=ps.psychologist_id WHERE ps.service_id=sv.id AND pl.location_id=$2))
			ORDER BY sv.name LIMIT 5`},
		{"location", `SELECT l.id,l.name,'Practice location',''::text
			FROM location l WHERE l.active AND (l.name ILIKE $1 OR l.id ILIKE $1)
			AND ($2='' OR l.id=$2)
			ORDER BY l.name LIMIT 5`},
		{"log", `SELECT a.id::text,COALESCE(b.code,u.email,'System'),
			concat_ws(' · ',a.action,NULLIF(b.code,''),NULLIF(u.email,'')),
			to_char(a.at AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD')
			FROM audit_log a LEFT JOIN app_user u ON u.id=a.actor_id LEFT JOIN booking b ON b.id=a.booking_id
			WHERE (a.id::text ILIKE $1 OR a.action ILIKE $1 OR COALESCE(u.email,'') ILIKE $1 OR COALESCE(b.code,'') ILIKE $1 OR a.detail::text ILIKE $1)
			AND ($2='' OR ` + bookingBranchSQL + `=$2 OR ($2='online' AND b.mode='online'))
			ORDER BY a.id DESC LIMIT 5`},
	}

	results := make([]AdminSearchResult, 0)
	for _, search := range searches {
		args := []any{pattern, location}
		if search.kind == "client" {
			args = []any{pattern}
		}
		rows, err := s.pool.Query(ctx, search.sql, args...)
		if err != nil {
			return nil, fmt.Errorf("admin search %s: %w", search.kind, err)
		}
		for rows.Next() {
			var hit AdminSearchResult
			hit.Kind = search.kind
			if err := rows.Scan(&hit.ID, &hit.Title, &hit.Subtitle, &hit.Date); err != nil {
				rows.Close()
				return nil, fmt.Errorf("admin search %s: %w", search.kind, err)
			}
			results = append(results, hit)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, fmt.Errorf("admin search %s: %w", search.kind, err)
		}
		rows.Close()
	}
	return results, nil
}

// PsychologistFilter is the "Our Psychologists" filter bar. Empty = any.
type PsychologistFilter struct {
	AgeGroup   string // adult | child_teen | family_couple
	Mode       string // online | in_person
	LocationID string
}

// PsychologistCard is public profile information only (G09-2).
type PsychologistCard struct {
	DirectoryMetadata map[string]any `json:"directoryMetadata,omitempty"`
	ID                string         `json:"id"`
	Name              string         `json:"name"`
	Title             string         `json:"title"`
	Specialty         string         `json:"specialty"`
	Bio               string         `json:"bio"`
	PhotoURL          string         `json:"photoUrl"`
	SessionTypes      []string       `json:"sessionTypes"`
	LocationIDs       []string       `json:"locationIds"`
	ServiceIDs        []string       `json:"serviceIds"`
}

const cardColumns = `
	p.directory_metadata, p.id, p.name, p.title, p.specialty, p.bio, p.photo_url, p.session_types,
	COALESCE((SELECT array_agg(location_id ORDER BY location_id) FROM psychologist_location WHERE psychologist_id = p.id), '{}'),
	COALESCE((SELECT array_agg(service_id ORDER BY service_id) FROM psychologist_service WHERE psychologist_id = p.id), '{}')`

// SearchPsychologists lists active psychologists matching every filter.
func (s *Store) SearchPsychologists(ctx context.Context, f PsychologistFilter) ([]PsychologistCard, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT `+cardColumns+`
		FROM psychologist p
		WHERE p.active
		  AND ($1 = '' OR EXISTS (
		        SELECT 1 FROM psychologist_service ps JOIN service sv ON sv.id = ps.service_id
		        WHERE ps.psychologist_id = p.id AND sv.active AND sv.age_group = $1))
		  AND ($2 = ''
		        OR ($2 = 'in_person' AND 'in_person' = ANY (p.session_types))
		        OR ($2 = 'online' AND p.session_types && ARRAY['chat', 'voice', 'video']))
		  AND ($3 = '' OR EXISTS (
		        SELECT 1 FROM psychologist_location pl
		        WHERE pl.psychologist_id = p.id AND pl.location_id = $3))
		ORDER BY p.name`, f.AgeGroup, f.Mode, f.LocationID)
	if err != nil {
		return nil, fmt.Errorf("search psychologists: %w", err)
	}
	return pgx.CollectRows(rows, scanCard)
}

// GetPsychologist returns one active psychologist's public profile.
func (s *Store) GetPsychologist(ctx context.Context, id string) (PsychologistCard, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+cardColumns+` FROM psychologist p WHERE p.active AND p.id = $1`, id)
	if err != nil {
		return PsychologistCard{}, err
	}
	c, err := pgx.CollectExactlyOneRow(rows, scanCard)
	return c, notFound(err)
}

func scanCard(row pgx.CollectableRow) (PsychologistCard, error) {
	var c PsychologistCard
	err := row.Scan(&c.DirectoryMetadata, &c.ID, &c.Name, &c.Title, &c.Specialty, &c.Bio, &c.PhotoURL, &c.SessionTypes, &c.LocationIDs, &c.ServiceIDs)
	return c, err
}

// SetPsychologistActive shows or hides a psychologist from clients.
func (s *Store) SetPsychologistActive(ctx context.Context, id string, active bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE psychologist SET active = $2 WHERE id = $1`, id, active)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
