-- Approved operational documents only; no automatic imports or client records.
CREATE TABLE knowledge_document (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
 content text NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 65536),
 approved boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,
 updated_by uuid NOT NULL REFERENCES app_user(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE knowledge_chunk (
 document_id uuid NOT NULL REFERENCES knowledge_document(id) ON DELETE CASCADE,
 ordinal integer NOT NULL,
 content text NOT NULL,
 search_vector tsvector NOT NULL,
 PRIMARY KEY (document_id, ordinal)
);
CREATE INDEX knowledge_chunk_search ON knowledge_chunk USING gin(search_vector);
