package cli

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"piwork/internal/releaseinfo"
	"strings"
	"time"

	"piwork/internal/client"
	"piwork/internal/localweb"
)

type desktopIdentity struct {
	coreURL       string
	credential    *client.Credential
	generation    int
	checked       bool
	offline       bool
	errorCode     string
	lastKnown     *client.Identity
	lastConfirmed string
}

func desktopError(w http.ResponseWriter, status int, code string) {
	desktopJSON(w, status, map[string]string{"code": code, "message": code})
}

func desktopJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func (d *nativeDesktop) sameOrigin(r *http.Request) bool {
	if r.Host != d.expectedHost() {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != d.origin {
		return false
	}
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
		return false
	}
	return true
}

func (d *nativeDesktop) cookieName() string {
	if d.hosted != nil {
		return d.hosted.CookieName
	}
	return fmt.Sprintf("__Host-piwork-desktop-%d", d.port)
}

func equalDesktopSecret(left, right string) bool {
	return len(left) == len(right) && subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

func (d *nativeDesktop) authorize(r *http.Request, mutation bool) (desktopSession, bool) {
	if !d.sameOrigin(r) {
		return desktopSession{}, false
	}
	name := d.cookieName()
	value := ""
	matches := 0
	for _, part := range strings.Split(r.Header.Get("Cookie"), ";") {
		part = strings.TrimSpace(part)
		if strings.HasPrefix(part, name+"=") {
			matches++
			value = strings.TrimPrefix(part, name+"=")
		}
	}
	if matches != 1 {
		return desktopSession{}, false
	}
	d.mu.Lock()
	session, ok := d.sessions[value]
	session.id = value
	if ok && !time.Now().Before(session.end) {
		delete(d.sessions, value)
		ok = false
	}
	d.mu.Unlock()
	if !ok || mutation && !equalDesktopSecret(r.Header.Get("X-Piwork-Csrf"), session.csrf) {
		return desktopSession{}, false
	}
	return session, true
}

func readDesktopObject(r *http.Request, limit int64) (map[string]json.RawMessage, error) {
	return localweb.ReadObject(r, limit)
}

func desktopInputError(w http.ResponseWriter, err error) {
	switch err.Error() {
	case "JSON_REQUIRED":
		desktopError(w, 415, "JSON_REQUIRED")
	case "REQUEST_TOO_LARGE":
		desktopError(w, 413, "REQUEST_TOO_LARGE")
	default:
		desktopError(w, 400, "INVALID_JSON")
	}
}

// browserSession transparently establishes transport state for an ordinary page.
// It does not establish a Core login or change the instance's shared credential.
func (d *nativeDesktop) browserSession(w http.ResponseWriter, r *http.Request) (desktopSession, bool, bool) {
	if session, ok := d.authorize(r, false); ok {
		return session, false, true
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.pruneSessionsLocked()
	if len(d.sessions) >= 128 {
		desktopError(w, 503, "LOCAL_SESSION_CAPACITY")
		return desktopSession{}, false, false
	}
	id, errID := d.newSecret()
	csrf, errCSRF := d.newSecret()
	if errID != nil || errCSRF != nil {
		desktopError(w, 503, "LOCAL_SESSION_UNAVAILABLE")
		return desktopSession{}, false, false
	}
	session := desktopSession{id: id, csrf: csrf, end: time.Now().Add(12 * time.Hour)}
	if d.sessions == nil {
		d.sessions = map[string]desktopSession{}
	}
	d.sessions[id] = session
	w.Header().Set("Set-Cookie", fmt.Sprintf("%s=%s; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200", d.cookieName(), id))
	return session, true, true
}

func (d *nativeDesktop) revokeLocked() {
	d.cancelPlatformAccessLocked()
	if d.transfers != nil {
		d.transfers.revoke(d.identity.credential != nil)
	}
	d.identity.credential = nil
	d.identity.checked = false
	d.identity.offline = false
	d.identity.errorCode = ""
	d.identity.lastKnown = nil
	d.identity.lastConfirmed = ""
	d.identity.generation++
	d.serviceEntries = map[string]*desktopServiceEntry{}
	d.serviceGrants = map[string]string{}
	d.serviceConns = map[string]int{}
}

func (d *nativeDesktop) revokeToken(coreURL, token string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.identity.credential == nil || d.identity.credential.Token != token || !sameCoreOrigin(d.identity.coreURL, coreURL) {
		return
	}
	d.revokeLocked()
	d.rememberCleanupLocked(coreURL, token)
}

func (d *nativeDesktop) verifyIdentity(ctx context.Context) {
	if d.private && d.hosted == nil {
		d.verifyPrivateOwner(ctx)
		return
	}
	d.mu.Lock()
	record, coreURL, generation := d.identity.credential, d.identity.coreURL, d.identity.generation
	d.mu.Unlock()
	if record == nil {
		return
	}
	api, err := d.client(coreURL, record.Token)
	if err != nil {
		d.mu.Lock()
		defer d.mu.Unlock()
		if generation != d.identity.generation || d.identity.credential != record {
			return
		}
		d.identity.checked = false
		d.identity.offline = true
		d.identity.errorCode = "CORE_UNAVAILABLE"
		return
	}
	checkCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var me client.Identity
	err = api.Request(checkCtx, http.MethodGet, "/api/v1/me", nil, &me)
	if err == nil && me.ID != record.User.ID {
		err = &client.APIError{Status: 401, Code: "IDENTITY_CHANGED", Text: "Core identity changed"}
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if generation != d.identity.generation || d.identity.credential != record {
		return
	}
	if err != nil {
		var apiErr *client.APIError
		if errors.As(err, &apiErr) && (apiErr.Status == 401 || apiErr.Status == 403) {
			d.revokeLocked()
			d.rememberCleanupLocked(record.CoreURL, record.Token)
			return
		}
		d.identity.checked = false
		d.identity.offline = true
		d.identity.errorCode = "CORE_UNAVAILABLE"
		return
	}
	d.identity.checked = true
	d.identity.offline = false
	d.identity.errorCode = ""
	known := record.User
	d.identity.lastKnown = &known
	d.identity.lastConfirmed = time.Now().UTC().Format(time.RFC3339Nano)
}

// Retained for callers already holding mu; network verification releases it.
func (d *nativeDesktop) verifyLocked(ctx context.Context) {
	d.mu.Unlock()
	d.verifyIdentity(ctx)
	d.mu.Lock()
}

func (d *nativeDesktop) view(ctx context.Context, csrf string) map[string]any {
	d.verifyIdentity(ctx)
	d.mu.Lock()
	defer d.mu.Unlock()
	state := "signed-out"
	if d.identity.offline {
		state = "offline"
	} else if d.identity.checked && d.identity.credential != nil {
		state = "authenticated"
	}
	value := map[string]any{"coreUrl": d.identity.coreURL, "state": state, "generation": d.identity.generation, "csrf": csrf}
	if d.pendingCleanup != nil {
		value["cleanupRequired"] = true
	}
	if state == "authenticated" {
		value["user"] = d.identity.credential.User
		value["expiresAt"] = d.identity.credential.ExpiresAt
	}
	if state == "offline" && d.identity.lastKnown != nil {
		value["lastKnownUser"] = d.identity.lastKnown
		value["lastConfirmedAt"] = d.identity.lastConfirmed
	}
	if d.identity.errorCode != "" {
		value["error"] = d.identity.errorCode
	}
	return value
}

func (d *nativeDesktop) serveAPI(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	mutation := r.Method != http.MethodGet
	if !d.sameOrigin(r) {
		desktopError(w, 403, "LOCAL_ORIGIN_DENIED")
		return
	}
	if path == "/_desktop/api/bootstrap" || path == "/_desktop/api/browser-access/reset" {
		desktopError(w, 404, "NOT_FOUND")
		return
	}
	if d.private && (path == "/_desktop/api/login" || path == "/_desktop/api/logout") {
		desktopError(w, 404, "NOT_FOUND")
		return
	}
	var session desktopSession
	var ok, created bool
	if path == "/_desktop/api/session" && r.Method == http.MethodGet && d.hosted == nil {
		session, created, ok = d.browserSession(w, r)
		if !ok {
			return
		}
	} else {
		session, ok = d.authorize(r, mutation)
	}
	if !ok {
		if mutation {
			desktopError(w, 403, "LOCAL_CSRF_OR_AUTH_REQUIRED")
		} else {
			desktopError(w, 401, "LOCAL_AUTH_REQUIRED")
		}
		return
	}

	if path == "/_desktop/api/about" || path == "/_desktop/api/session" || path == "/_desktop/api/login" || path == "/_desktop/api/logout" || path == "/_desktop/api/connection" || path == "/_desktop/api/status" || path == "/_desktop/api/preferences" {
		guarded, request, finish, allowed := d.guardAccess(w, r, session, false)
		if !allowed {
			return
		}
		defer finish()
		w, r = guarded, request
	}
	switch {
	case path == "/_desktop/api/about" && r.Method == http.MethodGet:
		program := "piwork-cli"
		if d.hosted != nil {
			program = "piwork-core"
		}
		desktopJSON(w, 200, releaseinfo.Read(program))
	case path == "/_desktop/api/preferences":
		d.servePreferences(w, r)
	case path == "/_desktop/api/session" && r.Method == http.MethodGet:
		value := d.view(r.Context(), session.csrf)
		if created {
			value["sessionCreated"] = true
		}
		desktopJSON(w, 200, value)
	case path == "/_desktop/api/login" && r.Method == http.MethodPost:
		d.login(w, r, session.csrf)
	case path == "/_desktop/api/logout" && r.Method == http.MethodPost:
		d.logout(w, r, session.csrf)
	case path == "/_desktop/api/connection" && r.Method == http.MethodPut:
		d.switchCore(w, r, session.csrf)
	case path == "/_desktop/api/status" && r.Method == http.MethodGet:
		d.status(w, r)
	default:
		guarded, request, finish, ok := d.guardContent(w, r, session)
		if !ok {
			return
		}
		defer finish()
		w, r = guarded, request
		if d.serveLogExports(w, r, session) {
			return
		}
		if d.serveTransfer(w, r, session) {
			return
		}
		if d.serveServiceEntryAPI(w, r) {
			return
		}
		if d.serveRunEvents(w, r) {
			return
		}
		if d.serveChatImage(w, r) {
			return
		}
		if d.serveKnownOperations(w, r) {
			return
		}
		if !d.serveControl(w, r) {
			desktopError(w, 501, "DESKTOP_ROUTE_UNAVAILABLE")
		}
	}
}

func (d *nativeDesktop) login(w http.ResponseWriter, r *http.Request, csrf string) {
	input, err := readDesktopObject(r, 1<<20)
	if err != nil {
		desktopInputError(w, err)
		return
	}
	var account, password string
	if json.Unmarshal(input["account"], &account) != nil || json.Unmarshal(input["password"], &password) != nil || strings.TrimSpace(account) == "" || password == "" {
		desktopError(w, 400, "INVALID_LOGIN")
		return
	}
	d.mu.Lock()
	if d.pendingCleanup != nil {
		d.mu.Unlock()
		desktopError(w, 409, "CREDENTIAL_CLEANUP_REQUIRED")
		return
	}
	d.revokeLocked()
	coreURL, generation := d.identity.coreURL, d.identity.generation
	d.mu.Unlock()
	api, err := d.client(coreURL, "")
	if err != nil {
		desktopError(w, 400, "INVALID_CORE_URL")
		return
	}
	record, err := api.Login(r.Context(), account, password)
	if err != nil {
		var apiErr *client.APIError
		if errors.As(err, &apiErr) && apiErr.Status >= 400 {
			desktopError(w, apiErr.Status, apiErr.Code)
		} else {
			desktopError(w, 503, "CORE_UNAVAILABLE")
		}
		return
	}
	d.mu.Lock()
	if generation != d.identity.generation || r.Context().Err() != nil {
		d.mu.Unlock()
		if revoke, err := d.client(coreURL, record.Token); err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			_ = revoke.Request(ctx, http.MethodPost, "/api/v1/logout", nil, nil)
			cancel()
		}
		desktopError(w, 409, "CONNECTION_CHANGED")
		return
	}
	if err := d.store.Save(record); err != nil {
		d.mu.Unlock()
		if revoke, err := d.client(coreURL, record.Token); err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			_ = revoke.Request(ctx, http.MethodPost, "/api/v1/logout", nil, nil)
			cancel()
		}
		desktopError(w, 503, "CREDENTIAL_STORAGE_UNAVAILABLE")
		return
	}
	d.identity.credential = &record
	d.identity.checked = true
	d.identity.offline = false
	known := record.User
	d.identity.lastKnown = &known
	d.identity.lastConfirmed = time.Now().UTC().Format(time.RFC3339Nano)
	d.mu.Unlock()
	desktopJSON(w, 200, d.view(r.Context(), csrf))
}

func (d *nativeDesktop) logout(w http.ResponseWriter, r *http.Request, csrf string) {
	result := d.logoutIdentity()
	result.View["csrf"] = csrf
	result.View["cleanupRequired"] = !result.CredentialCleared
	desktopJSON(w, 200, result)
}

func (d *nativeDesktop) switchCore(w http.ResponseWriter, r *http.Request, csrf string) {
	input, err := readDesktopObject(r, 1<<20)
	if err != nil {
		desktopInputError(w, err)
		return
	}
	var raw string
	if json.Unmarshal(input["coreUrl"], &raw) != nil || len(raw) > 2048 {
		desktopError(w, 400, "INVALID_CORE_URL")
		return
	}
	coreURL, err := client.DesktopCoreURL(raw)
	if err != nil {
		desktopError(w, 400, "INVALID_CORE_URL")
		return
	}
	d.mu.Lock()
	if d.private && sameCoreOrigin(d.identity.coreURL, coreURL) {
		d.mu.Unlock()
		desktopJSON(w, 200, d.view(r.Context(), csrf))
		return
	}
	if d.pendingCleanup != nil {
		d.mu.Unlock()
		desktopError(w, 409, "CREDENTIAL_CLEANUP_REQUIRED")
		return
	}
	if d.transfers != nil {
		d.transfers.revoke(true)
	}
	d.revokeLocked()
	d.identity.coreURL = coreURL
	if !d.private {
		if saved, err := d.store.Load(); err == nil && saved != nil && sameCoreOrigin(saved.CoreURL, coreURL) {
			d.identity.credential = saved
		}
	}
	d.mu.Unlock()
	desktopJSON(w, 200, d.view(r.Context(), csrf))
}

func (d *nativeDesktop) status(w http.ResponseWriter, r *http.Request) {
	view := d.view(r.Context(), "")
	coreURL, _ := view["coreUrl"].(string)
	anonymous, _ := d.client(coreURL, "")
	check := func(path string) map[string]any {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		var value json.RawMessage
		if err := anonymous.Request(ctx, http.MethodGet, path, nil, &value); err != nil {
			return map[string]any{"available": false, "error": "Core is unavailable"}
		}
		return map[string]any{"available": true, "value": value}
	}
	service := map[string]any{"available": false, "reason": "Connect to Core to check service access"}
	files := map[string]any{"available": false, "reason": "Connect to Core to check file access"}
	if view["state"] == "authenticated" {
		d.mu.Lock()
		token := ""
		if d.identity.credential != nil && d.identity.checked {
			token = d.identity.credential.Token
		}
		d.mu.Unlock()
		if token != "" || d.private {
			api, _ := d.client(coreURL, token)
			var capability struct {
				Protocols []string `json:"protocols"`
			}
			if err := api.Request(r.Context(), http.MethodGet, "/api/v1/service-access", nil, &capability); err == nil {
				available := false
				for _, protocol := range capability.Protocols {
					if protocol == "http" {
						available = true
					}
				}
				service = map[string]any{"available": available, "value": capability}
			}
			var file proxyFileCapability
			if err := api.Request(r.Context(), http.MethodGet, "/api/v1/file-access", nil, &file); err == nil {
				files = map[string]any{"available": file.valid() && file.Available, "value": file}
			}
		}
	}
	desktopJSON(w, 200, map[string]any{"coreUrl": coreURL, "health": check("/healthz"), "readiness": desktopReadiness(r.Context(), anonymous), "service": service, "files": files, "checkedAt": time.Now().UTC().Format(time.RFC3339Nano)})
}

// Readiness deliberately uses 503 for a valid not-ready snapshot. Preserve it
// without treating unrelated HTTP errors or malformed responses as facts.
func desktopReadiness(parent context.Context, core *client.Client) map[string]any {
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, core.Base.ResolveReference(&url.URL{Path: "/readyz"}).String(), nil)
	if err != nil {
		return map[string]any{"available": false, "error": "Readiness is unconfirmed"}
	}
	response, err := core.HTTP.Do(request)
	if err != nil {
		return map[string]any{"available": false, "error": "Core is unavailable"}
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusServiceUnavailable {
		return map[string]any{"available": false, "error": "Readiness is unconfirmed"}
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, 1<<20+1))
	var value struct {
		Ready  *bool  `json:"ready"`
		State  string `json:"state"`
		Status string `json:"status"`
	}
	if err != nil || len(raw) > 1<<20 || json.Unmarshal(raw, &value) != nil || value.Ready == nil || value.State == "" || (response.StatusCode == http.StatusServiceUnavailable && (*value.Ready || value.Status != "not_ready")) || (response.StatusCode == http.StatusOK && (!*value.Ready || value.Status != "ready")) {
		return map[string]any{"available": false, "error": "Readiness is unconfirmed"}
	}
	return map[string]any{"available": true, "value": json.RawMessage(raw)}
}
