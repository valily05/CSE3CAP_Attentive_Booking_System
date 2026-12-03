package httpapi

import (
	"careconnect/internal/app"
	"careconnect/internal/domain/wib"
	"net/http"
	"time"
)

func (s *server) urgentAvailability(w http.ResponseWriter, r *http.Request) {
	from, err := time.ParseInLocation(time.DateOnly, r.URL.Query().Get("from"), wib.Zone)
	if err != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	slots, err := s.app.UrgentAvailability(r.Context(), actorFrom(r.Context()), r.PathValue("code"), from, r.URL.Query().Get("psychologist"), r.URL.Query().Get("service"))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"slots": slots})
}
