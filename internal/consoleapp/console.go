// Package consoleapp implements the Core's hosted administration API.
package consoleapp

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
)

type consoleOptions struct{ coreURL, dataDir string }

type nativeConsole struct {
	hosted  *HostedOptions
	options consoleOptions
	mu      sync.Mutex
	uploads int
}

func (c *nativeConsole) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	if c.hosted == nil || c.hosted.Origin(r) == "" {
		consoleFailure(w, 400, "INVALID_HOST")
		return
	}
	contentRead := r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/console/api/admin/skills/") && strings.HasSuffix(r.URL.Path, "/file")
	if (r.URL.RawQuery != "" && !contentRead) || r.URL.Fragment != "" {
		consoleFailure(w, 404, "NOT_FOUND")
		return
	}
	if strings.HasPrefix(r.URL.Path, "/console/api/") {
		c.serveAPI(w, r)
		return
	}
	consoleFailure(w, http.StatusNotFound, "NOT_FOUND")
}

func consoleJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func consoleFailure(w http.ResponseWriter, status int, code string) {
	consoleJSON(w, status, map[string]string{"code": code, "message": code})
}
