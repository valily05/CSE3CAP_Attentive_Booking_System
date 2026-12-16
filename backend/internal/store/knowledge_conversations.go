package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// KnowledgeConversation is a private, bounded snapshot of an admin's own Q&A.
type KnowledgeConversation struct {
	ID        string                  `json:"id"`
	Title     string                  `json:"title"`
	Pinned    bool                    `json:"pinned"`
	UpdatedAt time.Time               `json:"updatedAt"`
	Messages  json.RawMessage         `json:"messages,omitempty"`
	Feedback  map[int]KnowledgeRating `json:"feedback,omitempty"`
}

// KnowledgeRating is owner-visible feedback for a saved answer.
type KnowledgeRating struct {
	Helpful bool   `json:"helpful"`
	Reason  string `json:"reason"`
}

// KnowledgeConversations lists only metadata owned by this authenticated administrator.
func (s *Store) KnowledgeConversations(ctx context.Context, owner string) ([]KnowledgeConversation, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text,title,pinned,updated_at FROM knowledge_conversation WHERE owner_id=$1 ORDER BY pinned DESC,updated_at DESC,id LIMIT 100`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KnowledgeConversation{}
	for rows.Next() {
		var c KnowledgeConversation
		if err := rows.Scan(&c.ID, &c.Title, &c.Pinned, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// CreateKnowledgeConversation enforces the per-account limit without changing existing chats.
func (s *Store) CreateKnowledgeConversation(ctx context.Context, owner string, at time.Time) (KnowledgeConversation, error) {
	var c KnowledgeConversation
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT id FROM app_user WHERE id=$1 FOR UPDATE`, owner); err != nil {
			return err
		}
		var count int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM knowledge_conversation WHERE owner_id=$1`, owner).Scan(&count); err != nil {
			return err
		}
		if count >= 100 {
			return ErrKnowledgeConflict
		}
		return tx.QueryRow(ctx, `INSERT INTO knowledge_conversation(owner_id,created_at,updated_at) VALUES($1,$2,$2) RETURNING id::text,title,pinned,updated_at,messages`, owner, at).Scan(&c.ID, &c.Title, &c.Pinned, &c.UpdatedAt, &c.Messages)
	})
	return c, err
}

// KnowledgeConversationByID prevents even another admin from reading this owner's saved answers.
func (s *Store) KnowledgeConversationByID(ctx context.Context, owner, id string) (KnowledgeConversation, error) {
	var c KnowledgeConversation
	err := s.pool.QueryRow(ctx, `SELECT id::text,title,pinned,updated_at,messages FROM knowledge_conversation WHERE owner_id=$1 AND id::text=$2`, owner, id).Scan(&c.ID, &c.Title, &c.Pinned, &c.UpdatedAt, &c.Messages)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, ErrNotFound
	}
	if err != nil {
		return c, err
	}
	rows, err := s.pool.Query(ctx, `SELECT message_index,helpful,reason FROM knowledge_feedback WHERE conversation_id::text=$1`, id)
	if err != nil {
		return c, err
	}
	defer rows.Close()
	c.Feedback = map[int]KnowledgeRating{}
	for rows.Next() {
		var index int
		var rating KnowledgeRating
		if err := rows.Scan(&index, &rating.Helpful, &rating.Reason); err != nil {
			return c, err
		}
		c.Feedback[index] = rating
	}
	return c, rows.Err()
}

// AppendKnowledgeMessage stores only an application-generated answer, never a client-supplied snapshot.
func (s *Store) AppendKnowledgeMessage(ctx context.Context, owner, id, title string, message json.RawMessage, at time.Time) (int, error) {
	var index int
	err := s.pool.QueryRow(ctx, `UPDATE knowledge_conversation SET messages=messages || jsonb_build_array($3::jsonb),title=CASE WHEN title='' THEN $4 ELSE title END,updated_at=$5 WHERE owner_id=$1 AND id::text=$2 AND jsonb_array_length(messages)<40 RETURNING jsonb_array_length(messages)-1`, owner, id, []byte(message), title, at).Scan(&index)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrKnowledgeConflict
	}
	return index, err
}

// PinKnowledgeConversation changes a flag only in the current administrator's account.
func (s *Store) PinKnowledgeConversation(ctx context.Context, owner, id string, pinned bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE knowledge_conversation SET pinned=$3 WHERE owner_id=$1 AND id::text=$2`, owner, id, pinned)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteKnowledgeConversation permanently deletes this owner's selected conversation.
func (s *Store) DeleteKnowledgeConversation(ctx context.Context, owner, id string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM knowledge_conversation WHERE owner_id=$1 AND id::text=$2`, owner, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
