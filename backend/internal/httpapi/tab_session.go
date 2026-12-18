package httpapi

import "net/http"

const tabHeader = "X-Attentive-Tab"

// The tab ID selects an HttpOnly cookie; it is not an authentication token.
// Requests from older API clients retain their existing cookie contract.
func requestSessionCookie(r *http.Request) (string, bool) {
	id := r.Header.Get(tabHeader)
	if id == "" {
		return sessionCookie, true
	}
	if len(id) != 32 {
		return "", false
	}
	for _, c := range id {
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return "", false
		}
	}
	return sessionCookie + "_t_" + id, true
}
