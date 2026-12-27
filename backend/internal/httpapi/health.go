package httpapi

import "net/http"

// Release builds set appVersion from the verified Git tag via -ldflags.
var appVersion = "dev"

// HandleHealthz responds with service liveness and version metadata.
func HandleHealthz(w http.ResponseWriter, r *http.Request) {
	NewHealthHandler(false)(w, r)
}

// NewHealthHandler responds with service liveness, version, and whether Bearer auth is required.
func NewHealthHandler(authRequired bool) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		WriteJSON(w, http.StatusOK, map[string]any{
			"status":       "ok",
			"version":      appVersion,
			"authRequired": authRequired,
		})
	}
}
