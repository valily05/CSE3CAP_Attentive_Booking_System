package store

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
)

// ErrKnowledgeConflict indicates a stale editor revision.
var ErrKnowledgeConflict = errors.New("knowledge document changed")

// KnowledgeDocument is a staff-approved operational reference, never an automatic data import.
type KnowledgeDocument struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Content   string    `json:"content,omitempty"`
	Approved  bool      `json:"approved"`
	Revision  int       `json:"revision"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// KnowledgeSource identifies an exact retrieved revision and excerpt.
type KnowledgeSource struct {
	Origin    string `json:"origin,omitempty"`
	Reference string `json:"reference,omitempty"`
	Citation  string `json:"citation,omitempty"`
	ID        string `json:"id"`
	Title     string `json:"title"`
	Revision  int    `json:"revision"`
	Ordinal   int    `json:"ordinal"`
	Content   string `json:"content"`
}

// KnowledgeDocuments returns source metadata without loading document bodies.
func (s *Store) KnowledgeDocuments(ctx context.Context) ([]KnowledgeDocument, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text,title,approved,revision,updated_at FROM knowledge_document ORDER BY updated_at DESC,id LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KnowledgeDocument{}
	for rows.Next() {
		var d KnowledgeDocument
		if err := rows.Scan(&d.ID, &d.Title, &d.Approved, &d.Revision, &d.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

// KnowledgeDocument retrieves a document for authorized staff editing.
func (s *Store) KnowledgeDocument(ctx context.Context, id string) (KnowledgeDocument, error) {
	var d KnowledgeDocument
	err := s.pool.QueryRow(ctx, `SELECT id::text,title,content,approved,revision,updated_at FROM knowledge_document WHERE id::text=$1`, id).Scan(&d.ID, &d.Title, &d.Content, &d.Approved, &d.Revision, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	return d, err
}

// SaveKnowledge atomically replaces the document and index; revisions prevent lost edits.
func (s *Store) SaveKnowledge(ctx context.Context, actor string, d KnowledgeDocument) (KnowledgeDocument, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if d.ID == "" {
			// Serialize the small-corpus size check without locking booking tables.
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(701842)`); err != nil {
				return err
			}
			var count int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM knowledge_document`).Scan(&count); err != nil {
				return err
			}
			if count >= 200 {
				return ErrKnowledgeConflict
			}
			if err := tx.QueryRow(ctx, `INSERT INTO knowledge_document(title,content,approved,updated_by) VALUES($1,$2,$3,$4) RETURNING id::text,revision,updated_at`, d.Title, d.Content, d.Approved, actor).Scan(&d.ID, &d.Revision, &d.UpdatedAt); err != nil {
				return err
			}
		} else {
			err := tx.QueryRow(ctx, `UPDATE knowledge_document SET title=$2,content=$3,approved=$4,updated_by=$5,revision=revision+1,updated_at=now() WHERE id::text=$1 AND revision=$6 RETURNING revision,updated_at`, d.ID, d.Title, d.Content, d.Approved, actor, d.Revision).Scan(&d.Revision, &d.UpdatedAt)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrKnowledgeConflict
			}
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM knowledge_chunk WHERE document_id::text=$1`, d.ID); err != nil {
				return err
			}
		}
		for i, chunk := range knowledgeChunks(d.Content) {
			if _, err := tx.Exec(ctx, `INSERT INTO knowledge_chunk(document_id,ordinal,content,search_vector) VALUES($1,$2,$3,to_tsvector('simple',$4))`, d.ID, i, chunk, d.Title+" "+chunk); err != nil {
				return err
			}
		}
		return audit(ctx, tx, actor, "knowledge:save", "", map[string]any{"documentId": d.ID, "revision": d.Revision, "approved": d.Approved})
	})
	return d, err
}

func knowledgeChunks(text string) []string {
	chars := []rune(text)
	out := []string{}
	for start := 0; start < len(chars); {
		end := min(start+1400, len(chars))
		out = append(out, string(chars[start:end]))
		if end == len(chars) {
			break
		}
		start = end - 160
	}
	return out
}

// DeleteKnowledge removes content and its index, respecting the editor revision.
func (s *Store) DeleteKnowledge(ctx context.Context, actor, id string, revision int) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `DELETE FROM knowledge_document WHERE id::text=$1 AND revision=$2`, id, revision)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrKnowledgeConflict
		}
		return audit(ctx, tx, actor, "knowledge:delete", "", map[string]any{"documentId": id})
	})
}

// SearchKnowledge ranks only approved chunks using parameterized multilingual lexical search.
func (s *Store) SearchKnowledge(ctx context.Context, query string) ([]KnowledgeSource, error) {
	// OR terms support natural-language questions; rank rewards overlap. No tsquery syntax from users.
	terms := strings.FieldsFunc(query, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	if len(terms) > 40 {
		terms = terms[:40]
	}
	rows, err := s.pool.Query(ctx, `WITH q AS (SELECT to_tsquery('simple',string_agg(quote_literal(term), ' | ')) AS value FROM unnest($1::text[]) term WHERE char_length(term)>2 AND lower(term) NOT IN ('the','and','for','what','how','can','does','are','this','that','with','you','yang','dan','apa','bagaimana','untuk'))
 SELECT d.id::text,d.title,d.revision,c.ordinal,c.content FROM knowledge_chunk c JOIN knowledge_document d ON d.id=c.document_id CROSS JOIN q WHERE d.approved AND c.search_vector @@ q.value ORDER BY ts_rank_cd(c.search_vector,q.value) DESC,d.id,c.ordinal LIMIT 6`, terms)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KnowledgeSource{}
	for rows.Next() {
		var v KnowledgeSource
		if err := rows.Scan(&v.ID, &v.Title, &v.Revision, &v.Ordinal, &v.Content); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// KnowledgeSourcesCurrent prevents returning evidence deleted, revoked or edited during generation.
func (s *Store) KnowledgeSourcesCurrent(ctx context.Context, sources []KnowledgeSource) (bool, error) {
	for _, v := range sources {
		var exists bool
		err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM knowledge_document WHERE id::text=$1 AND revision=$2 AND approved)`, v.ID, v.Revision).Scan(&exists)
		if err != nil {
			return false, err
		}
		if !exists {
			return false, nil
		}
	}
	return true, nil
}
