package webapp

import (
	"net/http"

	"strings"
)

const coreSettingsPrefix = "/_desktop/api/core/"

func (s *Server) serveCoreSettings(w http.ResponseWriter, r *http.Request) {
	escaped, ok := strings.CutPrefix(r.URL.EscapedPath(), coreSettingsPrefix)
	if !ok {
		webError(w, 404, "NOT_FOUND")
		return
	}
	request := r.Clone(r.Context())
	request.URL.Path = "/console/api/" + strings.TrimPrefix(r.URL.Path, coreSettingsPrefix)
	request.URL.RawPath = "/console/api/" + escaped
	s.console.ServeHTTP(w, request)
}
