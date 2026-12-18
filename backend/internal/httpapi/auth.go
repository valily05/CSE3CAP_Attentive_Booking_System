package httpapi

import (
	"encoding/hex"
	"net"
	"net/http"
	"strings"

	"careconnect/internal/app"
	"careconnect/internal/domain/auth"
)

func (s *server) resendVerification(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email  string `json:"email"`
		Locale string `json:"locale"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	address := strings.ToLower(strings.TrimSpace(in.Email))
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	for key, limit := range map[string]int{"verify-ip:" + host: 20, "verify-email:" + hex.EncodeToString(app.HashToken(address)): 5} {
		allowed, err := s.app.AllowUrgent(r.Context(), key, limit)
		if err != nil {
			writeError(w, r, err)
			return
		}
		if !allowed {
			w.Header().Set("Retry-After", "3600")
			writeJSON(w, 429, map[string]string{"error": "verification_rate_limit"})
			return
		}
	}
	if err := s.app.ResendVerification(r.Context(), address, in.Locale); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) signUp(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name           string `json:"name"`
		Email          string `json:"email"`
		Phone          string `json:"phone"`
		Password       string `json:"password"`
		AgreedPrivacy  bool   `json:"agreedPrivacy"`
		CheckInConsent bool   `json:"checkInConsent"`
		Locale         string `json:"locale"`
		Country        string `json:"country"`
		OtherCountry   string `json:"otherCountry"`
		City           string `json:"city"`
		TimeZone       string `json:"timeZone"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	err := s.app.SignUp(r.Context(), app.SignUpInput{Locale: in.Locale, SignUp: auth.SignUp{
		Name: in.Name, Email: in.Email, Phone: in.Phone, Password: in.Password,
		AgreedPrivacy: in.AgreedPrivacy, CheckInConsent: in.CheckInConsent,
		Country: in.Country, OtherCountry: in.OtherCountry, City: in.City, TimeZone: in.TimeZone,
	}})
	if err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

type tokenBody struct {
	Notify   bool   `json:"notify,omitempty"`
	Token    string `json:"token"`
	Password string `json:"password,omitempty"`
}

func (s *server) verify(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token  string `json:"token"`
		Notify bool   `json:"notify"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	address, err := s.app.VerifyEmailWithNotice(r.Context(), in.Token)
	if err != nil {
		writeError(w, r, err)
		return
	}
	if in.Notify {
		writeJSON(w, http.StatusOK, map[string]string{"email": address})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	token, err := s.app.Login(r.Context(), in.Email, in.Password)
	if err != nil {
		writeError(w, r, err)
		return
	}
	name, _ := requestSessionCookie(r)
	if previous, err := r.Cookie(name); err == nil {
		_ = s.app.Logout(r.Context(), previous.Value)
	}
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: token, Path: "/", HttpOnly: true, Secure: true,
		SameSite: http.SameSiteLaxMode, MaxAge: int(app.SessionLifetime.Seconds()),
	})
	s.authedAfterLogin(w, r, token)
}

func (s *server) authedAfterLogin(w http.ResponseWriter, r *http.Request, token string) {
	act, err := s.app.Authenticate(r.Context(), token)
	if err != nil {
		writeError(w, r, err)
		return
	}
	p, err := s.app.Me(r.Context(), act)
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	name, _ := requestSessionCookie(r)
	if c, err := r.Cookie(name); err == nil {
		_ = s.app.Logout(r.Context(), c.Value)
	}
	http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode})
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) forgot(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email  string `json:"email"`
		Locale string `json:"locale"`
	}
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if err := s.app.ForgotPassword(r.Context(), in.Email, in.Locale); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) reset(w http.ResponseWriter, r *http.Request) {
	var in tokenBody
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	address, err := s.app.ResetPasswordWithNotice(r.Context(), in.Token, in.Password)
	if err != nil {
		writeError(w, r, err)
		return
	}
	if in.Notify {
		writeJSON(w, http.StatusOK, map[string]string{"email": address})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) me(w http.ResponseWriter, r *http.Request) {
	p, err := s.app.Me(r.Context(), actorFrom(r.Context()))
	if err != nil {
		writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *server) unsubscribe(w http.ResponseWriter, r *http.Request) {
	var in tokenBody
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if err := s.app.Unsubscribe(r.Context(), in.Token); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) followUpOptIn(w http.ResponseWriter, r *http.Request) {
	var in tokenBody
	if err := decode(r, &in); err != nil {
		writeError(w, r, err)
		return
	}
	if err := s.app.FollowUpOptIn(r.Context(), in.Token); err != nil {
		writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
