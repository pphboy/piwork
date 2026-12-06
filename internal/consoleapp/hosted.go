package consoleapp

import (
	"errors"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"piwork/internal/client"
	"piwork/internal/contracts"
)

type HostedSession struct {
	ID, Token, CSRF string
	User            client.Identity
	ExpiresAt       time.Time
}

// HostedOptions supplies the unified application's session rather than a
// second login store, listener, installation lock, or operator identity.
type HostedOptions struct {
	CoreURL, DataDirectory string
	Origin                 func(*http.Request) string
	Transport              *http.Transport
	LegacyAssets           fs.FS
	Resolve                func(*http.Request) (HostedSession, error)
}

func NewHostedHandler(options HostedOptions) http.Handler {
	c := &nativeConsole{options: consoleOptions{coreURL: options.CoreURL, dataDir: options.DataDirectory}, hosted: &options}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		session, err := options.Resolve(r)
		if err != nil {
			consoleSessionFailure(w, err)
			return
		}
		if session.User.Role != "admin" {
			consoleFailure(w, 403, "PERMISSION_DENIED")
			return
		}
		copy := r.Clone(r.Context())
		if r.URL.Path == "/admin" || strings.HasPrefix(r.URL.Path, "/admin/") {
			u := *r.URL
			u.Path = strings.TrimPrefix(u.Path, "/admin")
			u.RawPath = ""
			if u.Path == "" {
				u.Path = "/"
			}
			copy.URL = &u
		}
		c.ServeHTTP(w, copy)
	})
}

func consoleSessionFailure(w http.ResponseWriter, err error) {
	status, _ := contracts.ProjectError(err)
	var apiErr *client.APIError
	if errors.As(err, &apiErr) {
		status = apiErr.Status
	}
	switch status {
	case http.StatusUnauthorized:
		consoleFailure(w, http.StatusUnauthorized, "AUTHENTICATION_REQUIRED")
	case http.StatusForbidden:
		consoleFailure(w, http.StatusForbidden, "PERMISSION_DENIED")
	default:
		consoleFailure(w, http.StatusBadGateway, "CORE_UNAVAILABLE")
	}
}

func (c *nativeConsole) client(base, token string) (*client.Client, error) {
	api, err := client.New(base, token)
	if err == nil && c.hosted != nil && c.hosted.Transport != nil {
		api.HTTP.Transport = c.hosted.Transport
	}
	return api, err
}
