package httpapi

import (
	"net/http"
)

func (s *server) adminAttention(w http.ResponseWriter, r *http.Request) {
	result, err := s.app.AdminAttention(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("location"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, 200, result)
}
