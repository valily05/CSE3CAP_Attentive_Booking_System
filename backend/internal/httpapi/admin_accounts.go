package httpapi

import (
	"net/http"

	"careconnect/internal/app"
)

func (s *server) adminAccounts(w http.ResponseWriter, r *http.Request) {
	rows, err := s.app.AdminAccounts(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accounts": rows})
}
func (s *server) inviteAdmin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email           string `json:"email"`
		CurrentPassword string `json:"currentPassword"`
		Locale          string `json:"locale"`
	}
	if decode(r, &in) != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	if err := s.app.InviteAdmin(r.Context(), actorFrom(r.Context()), in.Email, in.CurrentPassword, in.Locale); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (s *server) setAdminAccess(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CurrentPassword string `json:"currentPassword"`
		Disabled        *bool  `json:"disabled"`
	}
	if decode(r, &in) != nil || in.Disabled == nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	if err := s.app.SetAdminDisabled(r.Context(), actorFrom(r.Context()), r.PathValue("id"), in.CurrentPassword, *in.Disabled); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (s *server) acceptAdminInvitation(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if decode(r, &in) != nil {
		writeError(w, r, app.ErrBadRequest)
		return
	}
	address, err := s.app.AcceptAdminInvitation(r.Context(), in.Token, in.Password)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"email": address})
}
