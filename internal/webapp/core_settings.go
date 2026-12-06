package webapp

import (
	"net/http"
	"net/url"
	"strings"

	"piwork/internal/localweb"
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

// Core Settings shares the hosted Desktop entry. Legacy page bookmarks only
// redirect to known UI routes, never to an API or an upstream address.
func coreSettingsRedirect(target *url.URL) string {
	path := target.EscapedPath()
	if path == "/admin" || path == "/admin/" {
		path = "/runtime"
	} else if strings.HasPrefix(path, "/admin/") {
		path = strings.TrimPrefix(path, "/admin")
	}
	switch path {
	case "/default-work":
		path = "/defaults"
	case "/runtime", "/skills", "/packages", "/models", "/about":
	case "/setup":
		if target.RawQuery == "step=prepare" {
			path += "?step=prepare"
		}
	default:
		parts := strings.Split(strings.TrimPrefix(path, "/"), "/")
		if len(parts) == 3 && parts[0] == "models" && parts[1] == "providers" {
			if _, valid := localweb.ResourcePart(parts[2], localweb.IDPattern); valid {
				return "/#/core" + path
			}
			return ""
		}
		if len(parts) != 2 {
			return ""
		}
		pattern := localweb.IDPattern
		switch parts[0] {
		case "skills", "packages":
			pattern = localweb.NamePattern
		case "operations", "models":
		default:
			return ""
		}
		if _, valid := localweb.ResourcePart(parts[1], pattern); !valid {
			return ""
		}
	}
	return "/#/core" + path
}
