package store

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"careconnect/internal/domain/booking"
	"careconnect/internal/domain/reports"
)

// ReportRows returns anonymous report rows for bookings starting in [from, to).
func (s *Store) ReportRows(ctx context.Context, from, to time.Time) ([]reports.Row, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT status, psychologist_id, COALESCE(location_id, 'online'), service_id
		FROM booking WHERE start_at >= $1 AND start_at < $2`, from, to)
	if err != nil {
		return nil, fmt.Errorf("report rows: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (reports.Row, error) {
		var row reports.Row
		var status string
		err := r.Scan(&status, &row.PsychologistID, &row.Place, &row.ServiceID)
		row.Status = booking.Status(status)
		return row, err
	})
}

// Settings are the admin-adjustable "starting numbers" (G09-9).
type Settings struct {
	UrgentWaitWarning time.Duration `json:"urgentWaitWarning"`
	MinLead           time.Duration `json:"minLead"`
	ChangeCutoff      time.Duration `json:"changeCutoff"` // time of day, WIB
	Break             time.Duration `json:"break"`
	ReminderFirst     time.Duration `json:"reminderFirst"`
	ReminderSecond    time.Duration `json:"reminderSecond"`
	FollowUpAfter     time.Duration `json:"followUpAfter"`
	FollowUpCooldown  time.Duration `json:"followUpCooldown"`
}

// ErrInvalidSetting means a value is outside what the appendix allows.
var ErrInvalidSetting = errors.New("setting value is not allowed")

const day = 24 * time.Hour

func (st *Settings) fields() map[string]struct {
	ptr  *time.Duration
	unit time.Duration
} {
	type f = struct {
		ptr  *time.Duration
		unit time.Duration
	}
	return map[string]f{
		"urgent_wait_warning_minutes": {&st.UrgentWaitWarning, time.Minute},
		"min_lead_minutes":            {&st.MinLead, time.Minute},
		"change_cutoff_minute":        {&st.ChangeCutoff, time.Minute},
		"break_minutes":               {&st.Break, time.Minute},
		"reminder_first_minutes":      {&st.ReminderFirst, time.Minute},
		"reminder_second_minutes":     {&st.ReminderSecond, time.Minute},
		"follow_up_days":              {&st.FollowUpAfter, day},
		"follow_up_cooldown_days":     {&st.FollowUpCooldown, day},
	}
}

// Settings loads the current settings.
func (s *Store) Settings(ctx context.Context) (Settings, error) {
	var st Settings
	fields := st.fields()
	rows, err := s.pool.Query(ctx, `SELECT key, value FROM setting`)
	if err != nil {
		return st, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var v int
		if err := rows.Scan(&k, &v); err != nil {
			return st, err
		}
		if f, ok := fields[k]; ok {
			*f.ptr = time.Duration(v) * f.unit
		}
	}
	return st, rows.Err()
}

func (st Settings) validate() error {
	switch {
	case st.FollowUpAfter != 30*day && st.FollowUpAfter != 60*day && st.FollowUpAfter != 90*day:
		return fmt.Errorf("follow-up wait must be 30, 60 or 90 days: %w", ErrInvalidSetting)
	case st.ChangeCutoff < 0 || st.ChangeCutoff >= day:
		return fmt.Errorf("change cutoff must be a time of day: %w", ErrInvalidSetting)
	case st.ReminderSecond <= 0 || st.ReminderFirst <= st.ReminderSecond:
		return fmt.Errorf("first reminder must come before the second: %w", ErrInvalidSetting)
	case st.Break < 0 || st.Break > 2*time.Hour || st.MinLead < 0 || st.FollowUpCooldown < 0:
		return fmt.Errorf("negative or oversized value: %w", ErrInvalidSetting)
	}
	return nil
}

// UpdateSettings saves all settings and records the change in the history.
func (s *Store) UpdateSettings(ctx context.Context, st Settings, actorID string) error {
	if err := st.validate(); err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	changes := []change{}
	fields := st.fields()
	for _, k := range slices.Sorted(maps.Keys(fields)) {
		value := int(*fields[k].ptr / fields[k].unit)
		var old int
		err := tx.QueryRow(ctx, `SELECT value FROM setting WHERE key = $1 FOR UPDATE`, k).Scan(&old)
		if errors.Is(err, pgx.ErrNoRows) {
			continue // nothing stored under this key, so nothing to update
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE setting SET value = $2 WHERE key = $1`, k, value); err != nil {
			return err
		}
		changes = addChange(changes, k, old, value)
	}
	if err := audit(ctx, tx, actorID, "settings", "", map[string]any{"settings": st, "changes": changes}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// ClientSummary is what an admin sees when picking a client.
type ClientSummary struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Phone string `json:"phone"`
	Email string `json:"email"`
}

// SearchClients finds clients by name, email or phone (admin only).
// Archived clients are left out: staff should not book someone they retired.
func (s *Store) SearchClients(ctx context.Context, q string) ([]ClientSummary, error) {
	digits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, q)
	rows, err := s.pool.Query(ctx, `
		SELECT id, name, phone, email FROM client
		WHERE archived_at IS NULL
		  AND (name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%'
		   OR ($2 <> '' AND regexp_replace(phone, '\D', '', 'g') LIKE '%' || $2 || '%'))
		ORDER BY name LIMIT 20`, q, digits)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ClientSummary])
}

// HistoryEntry is one line of the admin change history.
type HistoryEntry struct {
	At     time.Time `json:"at"`
	Actor  string    `json:"actor"` // email of the staff member, or "system"
	Action string    `json:"action"`
	Code   string    `json:"code,omitempty"`
	// Detail is what was recorded with the action, plus the names behind its IDs.
	Detail map[string]any `json:"detail,omitempty"`
}

// History returns the newest changes first.
func (s *Store) History(ctx context.Context, limit int) ([]HistoryEntry, error) {
	return s.HistoryAtBranch(ctx, limit, "")
}

// HistoryAtBranch returns booking activity for the selected branch.
func (s *Store) HistoryAtBranch(ctx context.Context, limit int, location string) ([]HistoryEntry, error) {
	return s.searchHistoryAtBranch(ctx, limit, location, "")
}

// SearchHistoryAtBranch filters branch activity by the supplied search term.
func (s *Store) SearchHistoryAtBranch(ctx context.Context, limit int, location, query string) ([]HistoryEntry, error) {
	return s.searchHistoryAtBranch(ctx, limit, location, query)
}

func (s *Store) searchHistoryAtBranch(ctx context.Context, limit int, location, query string) ([]HistoryEntry, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.at, COALESCE(u.email, 'system'), a.action, COALESCE(b.code, ''),
		       a.detail || jsonb_strip_nulls(jsonb_build_object(
		           'clientName', COALESCE(dc.name, bc.name),
		           'fromClientName', fc.name,
		           'psychologistName', COALESCE(dp.name, bp.name),
		           'bookingServiceId', b.service_id,
		           'bookingStart', b.start_at,
		           'cancelReason', CASE WHEN a.action LIKE '%→cancelled' THEN b.cancel_reason END))
		FROM audit_log a
		LEFT JOIN app_user u ON u.id = a.actor_id
		LEFT JOIN booking b ON b.id = a.booking_id
		LEFT JOIN client bc ON bc.id = b.client_id
		LEFT JOIN psychologist bp ON bp.id = b.psychologist_id
		LEFT JOIN client dc ON dc.id::text = a.detail->>'clientId'
		LEFT JOIN client fc ON fc.id::text = a.detail->>'fromClientId'
		LEFT JOIN psychologist dp ON dp.id::text = a.detail->>'psychologistId'
		WHERE ($2='' OR b.location_id=$2 OR EXISTS (
			SELECT 1 FROM psychologist_location pl
			WHERE pl.location_id = $2
			  AND pl.psychologist_id::text = a.detail->>'psychologistId'
		))
		  AND ($3='' OR a.id::text ILIKE '%'||$3||'%' OR a.action ILIKE '%'||$3||'%'
		       OR COALESCE(u.email,'') ILIKE '%'||$3||'%' OR COALESCE(b.code,'') ILIKE '%'||$3||'%'
		       OR a.detail::text ILIKE '%'||$3||'%')
		ORDER BY a.id DESC LIMIT $1`, limit, location, query)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[HistoryEntry])
}

// PsychologistNames maps IDs to names, for report labels.
func (s *Store) PsychologistNames(ctx context.Context) (map[string]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text, name FROM psychologist`)
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			return nil, err
		}
		out[id] = name
	}
	return out, rows.Err()
}

// ClientRecord is a directory row: contact details plus what an admin needs to
// judge whether the person is still coming. It carries no clinical information.
type ClientRecord struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Phone         string     `json:"phone"`
	Email         string     `json:"email"`
	FollowUpOptIn bool       `json:"followUpOptIn"`
	Unsubscribed  bool       `json:"unsubscribed"`
	HasAccount    bool       `json:"hasAccount"`
	CreatedAt     time.Time  `json:"createdAt"`
	LastSessionAt *time.Time `json:"lastSessionAt"`
	LastStatus    string     `json:"lastStatus"`
	HasUpcoming   bool       `json:"hasUpcoming"`
}

// clientRecordsQuery reads a directory row. $1 is the search text, $2 the
// location, $3 the client id (empty for the whole list).
const clientRecordsQuery = `
	SELECT c.id, c.name, c.phone, c.email,
	       c.agreed_to_messages, c.unsubscribed,
	       c.user_id IS NOT NULL, c.created_at,
	       last.start_at, COALESCE(last.status, ''),
	       EXISTS (SELECT 1 FROM booking u WHERE u.client_id = c.id
	                 AND u.status = 'confirmed' AND u.start_at > now())
	FROM client c
	LEFT JOIN LATERAL (
	    SELECT start_at, status FROM booking b
	    WHERE b.client_id = c.id AND b.start_at <= now()
	      AND b.status IN ('attended', 'no_show', 'confirmed')
	    ORDER BY b.start_at DESC LIMIT 1
	) last ON true
	WHERE c.archived_at IS NULL`

func collectClientRecords(rows pgx.Rows) ([]ClientRecord, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (ClientRecord, error) {
		var c ClientRecord
		var last *time.Time
		err := r.Scan(&c.ID, &c.Name, &c.Phone, &c.Email, &c.FollowUpOptIn, &c.Unsubscribed,
			&c.HasAccount, &c.CreatedAt, &last, &c.LastStatus, &c.HasUpcoming)
		c.LastSessionAt = last
		return c, err
	})
}

// ClientDirectory lists live clients with their last-session facts.
func (s *Store) ClientDirectory(ctx context.Context, q, location string) ([]ClientRecord, error) {
	rows, err := s.pool.Query(ctx, clientRecordsQuery+`
		  AND ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR c.email ILIKE '%' || $1 || '%'
		               OR c.phone ILIKE '%' || $1 || '%')
		  AND ($2 = '' OR EXISTS (SELECT 1 FROM booking b WHERE b.client_id = c.id AND b.location_id = $2))
		ORDER BY c.name, c.id LIMIT 200`, q, location)
	if err != nil {
		return nil, err
	}
	return collectClientRecords(rows)
}

// ArchivedClientDirectory lists archived clients for the admin restore view.
func (s *Store) ArchivedClientDirectory(ctx context.Context, q string) ([]ClientRecord, error) {
	query := strings.Replace(clientRecordsQuery, "WHERE c.archived_at IS NULL", "WHERE c.archived_at IS NOT NULL", 1)
	rows, err := s.pool.Query(ctx, query+`
		  AND ($1 = '' OR c.name ILIKE '%' || $1 || '%' OR c.email ILIKE '%' || $1 || '%'
	               OR c.phone ILIKE '%' || $1 || '%')
		ORDER BY c.archived_at DESC, c.name, c.id LIMIT 200`, q)
	if err != nil {
		return nil, err
	}
	return collectClientRecords(rows)
}

// ClientByID reads one live client, for the edit dialog and the booking form.
func (s *Store) ClientByID(ctx context.Context, id string) (ClientRecord, error) {
	rows, err := s.pool.Query(ctx, clientRecordsQuery+` AND c.id::text = $1`, id)
	if err != nil {
		return ClientRecord{}, err
	}
	records, err := collectClientRecords(rows)
	if err != nil {
		return ClientRecord{}, err
	}
	if len(records) == 0 {
		return ClientRecord{}, ErrNotFound
	}
	return records[0], nil
}

// UpdateClientContact changes the name and phone. The email deliberately does
// not change here: it is the sign-in credential, so it waits for the client to
// confirm a link (see IssueAdminEmailChange).
func (s *Store) UpdateClientContact(ctx context.Context, id, name, phone, actorID string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var oldName, oldPhone string
		if err := tx.QueryRow(ctx, `SELECT name, phone FROM client WHERE id = $1 AND archived_at IS NULL FOR UPDATE`, id).Scan(&oldName, &oldPhone); err != nil {
			return notFound(err)
		}
		if _, err := tx.Exec(ctx, `UPDATE client SET name = $2, phone = $3 WHERE id = $1`, id, name, phone); err != nil {
			return err
		}
		changes := addChange([]change{}, "name", oldName, name)
		changes = addChange(changes, "phone", oldPhone, phone)
		return audit(ctx, tx, actorID, "client:update", "", map[string]any{"clientId": id, "changes": changes})
	})
}

// ArchiveClient retires a client without touching their bookings or history.
func (s *Store) ArchiveClient(ctx context.Context, id, actorID string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE client SET archived_at = now() WHERE id = $1 AND archived_at IS NULL`, id)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return audit(ctx, tx, actorID, "client:archive", "", map[string]any{"clientId": id})
	})
}

// RestoreClient undoes ArchiveClient.
func (s *Store) RestoreClient(ctx context.Context, id, actorID string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE client SET archived_at = NULL WHERE id = $1 AND archived_at IS NOT NULL`, id)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return audit(ctx, tx, actorID, "client:restore", "", map[string]any{"clientId": id})
	})
}

// SetClientFollowUpOptIn is the G09-8 consent switch. A client who unsubscribed
// stays unsubscribed: consent cannot be granted on their behalf.
func (s *Store) SetClientFollowUpOptIn(ctx context.Context, id string, optIn bool, actorID string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var old bool
		if err := tx.QueryRow(ctx, `SELECT agreed_to_messages FROM client WHERE id = $1 AND archived_at IS NULL FOR UPDATE`, id).Scan(&old); err != nil {
			return notFound(err)
		}
		if _, err := tx.Exec(ctx, `UPDATE client SET agreed_to_messages = $2 WHERE id = $1`, id, optIn); err != nil {
			return err
		}
		return audit(ctx, tx, actorID, "client:follow_up", "", map[string]any{"clientId": id, "optIn": optIn, "changes": addChange([]change{}, "optIn", old, optIn)})
	})
}
