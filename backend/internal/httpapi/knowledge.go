package httpapi

import (
	"net/http"

	"careconnect/internal/app"
	"careconnect/internal/store"
)

func (s *server) knowledgeConversations(w http.ResponseWriter, r *http.Request) {
	items, err := s.app.KnowledgeConversations(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"conversations": items})
}
func (s *server) createKnowledgeConversation(w http.ResponseWriter, r *http.Request) {
	var body struct{}
	if err := decode(r, &body); err != nil {
		writeError(w, r, err)
		return
	}
	item, err := s.app.CreateKnowledgeConversation(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, item)
}
func (s *server) knowledgeConversation(w http.ResponseWriter, r *http.Request) {
	item, err := s.app.KnowledgeConversation(r.Context(), actorFrom(r.Context()), r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}
func (s *server) pinKnowledgeConversation(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Pinned bool `json:"pinned"`
	}
	if err := decode(r, &body); err != nil {
		writeError(w, r, err)
		return
	}
	if err := s.app.PinKnowledgeConversation(r.Context(), actorFrom(r.Context()), r.PathValue("id"), body.Pinned); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (s *server) deleteKnowledgeConversation(w http.ResponseWriter, r *http.Request) {
	if err := s.app.DeleteKnowledgeConversation(r.Context(), actorFrom(r.Context()), r.PathValue("id")); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) systemKnowledge(w http.ResponseWriter, r *http.Request) {
	sources, err := s.app.SystemKnowledge(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"sources": sources})
}
func (s *server) knowledgeClients(w http.ResponseWriter, r *http.Request) {
	clients, err := s.app.KnowledgeClients(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("q"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"clients": clients, "limited": len(clients) >= 20})
}
func (s *server) knowledgeClientSchedule(w http.ResponseWriter, r *http.Request) {
	out, err := s.app.KnowledgeClientSchedule(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("clientId"), r.URL.Query().Get("date"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *server) knowledgeStatus(w http.ResponseWriter, r *http.Request) {
	enabled, err := s.app.KnowledgeStatus(actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": enabled})
}
func (s *server) knowledgeDocuments(w http.ResponseWriter, r *http.Request) {
	docs, err := s.app.KnowledgeDocuments(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"documents": docs})
}
func (s *server) knowledgeDocument(w http.ResponseWriter, r *http.Request) {
	doc, err := s.app.KnowledgeDocument(r.Context(), actorFrom(r.Context()), r.PathValue("id"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}
func (s *server) saveKnowledge(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Title    string `json:"title"`
		Content  string `json:"content"`
		Approved bool   `json:"approved"`
		Revision int    `json:"revision"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	doc, err := s.app.SaveKnowledge(r.Context(), actorFrom(r.Context()), store.KnowledgeDocument{ID: r.PathValue("id"), Title: in.Title, Content: in.Content, Approved: in.Approved, Revision: in.Revision})
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}
func (s *server) deleteKnowledge(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int `json:"revision"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if err := s.app.DeleteKnowledge(r.Context(), actorFrom(r.Context()), r.PathValue("id"), in.Revision); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (s *server) askKnowledge(w http.ResponseWriter, r *http.Request) {
	var in app.KnowledgeInput
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	out, err := s.app.AskKnowledge(r.Context(), actorFrom(r.Context()), in)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *server) knowledgeFeedback(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Index   int    `json:"index"`
		Helpful *bool  `json:"helpful"`
		Reason  string `json:"reason"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if in.Helpful == nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	if err := s.app.KnowledgeFeedback(r.Context(), actorFrom(r.Context()), r.PathValue("id"), in.Index, *in.Helpful, in.Reason); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
