package webapp

import (
	"context"
	"net/http"
	"strings"
	"time"

	"piwork/internal/cli"
	"piwork/internal/client"
	"piwork/internal/contracts"
)

func (s *Server) privateContext(w http.ResponseWriter, r *http.Request, create bool) (*session, error) {
	ss, err := s.authenticate(r)
	if err == nil || !create {
		return ss, err
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var owner client.Identity
	if err := s.api("").Request(ctx, http.MethodGet, "/api/v1/me", nil, &owner); err != nil {
		return nil, err
	}
	if owner.ID == "" || owner.Role != "admin" {
		return nil, contracts.NewError("CORE_UNAVAILABLE", "")
	}
	ss, err = s.openBrowserContext(r, client.Credential{
		CoreURL: s.options.CoreURL, User: owner,
		ExpiresAt: time.Now().Add(24 * time.Hour).UTC().Format(time.RFC3339Nano),
	})
	if err == nil {
		s.setBrowserCookie(w, ss)
	}
	return ss, err
}

func bindBrowserLifetime(r *http.Request, ss *session) (*http.Request, func()) {
	ctx, cancel := context.WithCancel(r.Context())
	stop := context.AfterFunc(ss.lifetime, cancel)
	if ss.lifetime.Err() != nil {
		cancel()
	}
	return r.WithContext(ctx), func() {
		stop()
		cancel()
	}
}

func (s *Server) servePrivate(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	if strings.HasPrefix(path, "/services/") {
		if _, _, _, _, _, ok := cli.ParseHostedServicePath(r.URL.EscapedPath()); !ok {
			webError(w, 400, "INVALID_SERVICE_ENTRY")
			return
		}
		if !s.sameOrigin(r, r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions) {
			webError(w, 403, "ORIGIN_INVALID")
			return
		}
		ss, err := s.privateContext(w, r, r.Method == http.MethodGet && strings.Contains(r.Header.Get("Accept"), "text/html"))
		if err != nil {
			sendError(w, err)
			return
		}
		request, done := bindBrowserLifetime(r, ss)
		defer done()
		ss.desktop.ServeService(w, request)
		return
	}
	if path == "/_web/api/onboarding" || strings.HasPrefix(path, "/_desktop/") {
		if !s.sameOrigin(r, r.Method != http.MethodGet && r.Method != http.MethodHead) {
			webError(w, 403, "ORIGIN_INVALID")
			return
		}
		readsContext := path == "/_desktop/api/session" || path == coreSettingsPrefix+"session"
		ss, err := s.privateContext(w, r, readsContext && r.Method == http.MethodGet)
		if err != nil {
			sendError(w, err)
			return
		}
		r, done := bindBrowserLifetime(r, ss)
		defer done()
		switch {
		case readsContext && r.Method == http.MethodGet:
			s.writeSession(w, r, ss)
		case readsContext:
			webError(w, 405, "METHOD_NOT_ALLOWED")
		case path == "/_web/api/onboarding" && r.Method == http.MethodGet:
			s.onboarding(w, r, ss)
		case path == "/_web/api/onboarding":
			webError(w, 405, "METHOD_NOT_ALLOWED")
		case strings.HasPrefix(path, coreSettingsPrefix):
			s.serveCoreSettings(w, r)
		default:
			ss.desktop.ServeHTTP(w, r)
		}
		return
	}
	if next := coreSettingsRedirect(r.URL); next != "" && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
		http.Redirect(w, r, next, http.StatusSeeOther)
		return
	}
	cli.ServeHostedDesktopAsset(w, r)
}
