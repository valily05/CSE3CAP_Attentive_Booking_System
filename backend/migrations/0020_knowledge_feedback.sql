-- Feedback is evaluation metadata, not automatic model training.
CREATE TABLE knowledge_feedback (
 conversation_id uuid NOT NULL REFERENCES knowledge_conversation(id) ON DELETE CASCADE,
 message_index int NOT NULL CHECK(message_index BETWEEN 0 AND 39),
 helpful boolean NOT NULL,
 reason text NOT NULL DEFAULT '' CHECK(reason IN ('','incorrect','irrelevant','missing_information')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(conversation_id,message_index)
);
