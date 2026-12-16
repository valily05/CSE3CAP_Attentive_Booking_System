-- Saved operational Q&A belongs to one administrator, never a shared client history.
CREATE TABLE knowledge_conversation (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
 title text NOT NULL DEFAULT '',
 pinned boolean NOT NULL DEFAULT false,
 messages jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(messages)='array' AND jsonb_array_length(messages)<=40),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_conversation_owner ON knowledge_conversation(owner_id,pinned DESC,updated_at DESC);
