package httpapi

import "net/http"

func (s *server) adminWaitingRequests(w http.ResponseWriter, r *http.Request) {
	items, err := s.app.AdminWaitingRequests(r.Context(), actorFrom(r.Context()), r.URL.Query().Get("location"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}
