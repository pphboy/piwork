package consoleapp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"

	"piwork/internal/client"
	"piwork/internal/contracts"
)

func TestHostedConsoleBrandAssetsUseAdminPrefixAndExactPaths(t *testing.T) {
	origin := "http://localhost:17891"
	logo := []byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"></svg>`)
	favicon := []byte("synthetic favicon bytes")
	assets := fstest.MapFS{
		"static/public/index.html":         &fstest.MapFile{Data: []byte(`<html><head><link rel="icon" type="image/png" href="/piwork-favicon.png"></head><body><img class="brand-logo" src="/piwork-logo.svg" alt=""></body></html>`)},
		"static/public/piwork-logo.svg":    &fstest.MapFile{Data: logo},
		"static/public/piwork-favicon.png": &fstest.MapFile{Data: favicon},
	}
	handler := NewHostedHandler(HostedOptions{Origin: func(*http.Request) string { return origin }, LegacyAssets: assets, Resolve: func(*http.Request) (HostedSession, error) {
		return HostedSession{ID: "admin", User: client.Identity{ID: "admin", Role: "admin"}}, nil
	}})
	serve := func(path string) *httptest.ResponseRecorder {
		t.Helper()
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, origin+path, nil))
		return response
	}
	page := serve("/admin")
	if page.Code != http.StatusOK || !strings.Contains(page.Body.String(), `href="/admin/piwork-favicon.png"`) || !strings.Contains(page.Body.String(), `src="/admin/piwork-logo.svg"`) {
		t.Fatal("admin HTML did not prefix the brand asset references", page.Code, page.Body.String())
	}
	for path, expected := range map[string]struct {
		contentType string
		body        []byte
	}{
		"/piwork-logo.svg":          {"image/svg+xml", logo},
		"/piwork-favicon.png":       {"image/png", favicon},
		"/admin/piwork-logo.svg":    {"image/svg+xml", logo},
		"/admin/piwork-favicon.png": {"image/png", favicon},
	} {
		response := serve(path)
		body, _ := io.ReadAll(response.Body)
		if response.Code != http.StatusOK || response.Header().Get("Content-Type") != expected.contentType || string(body) != string(expected.body) {
			t.Fatalf("admin brand asset %s returned %d (%s)", path, response.Code, response.Header().Get("Content-Type"))
		}
	}
	for _, path := range []string{"/piwork-logo.png", "/admin/piwork-logo.png"} {
		if old := serve(path); old.Code != http.StatusNotFound {
			t.Fatalf("old logo path %s returned brand bytes: %d", path, old.Code)
		}
	}
}

func TestConsoleAvailabilitySessionErrorsKeepTheirClassification(t *testing.T) {
	for _, test := range []struct {
		name   string
		err    error
		status int
		code   string
	}{
		{"network", &client.APIError{Code: "NETWORK_ERROR", Text: "private synthetic detail"}, 502, "CORE_UNAVAILABLE"},
		{"timeout", context.DeadlineExceeded, 502, "CORE_UNAVAILABLE"},
		{"unexpected", errors.New("private synthetic detail"), 502, "CORE_UNAVAILABLE"},
		{"Core-unauthorized", &client.APIError{Status: 401, Code: "AUTHENTICATION_REQUIRED"}, 401, "AUTHENTICATION_REQUIRED"},
		{"local-unauthorized", contracts.NewError("AUTHENTICATION_REQUIRED", ""), 401, "AUTHENTICATION_REQUIRED"},
		{"Core-forbidden", &client.APIError{Status: 403, Code: "PERMISSION_DENIED"}, 403, "PERMISSION_DENIED"},
		{"local-forbidden", contracts.NewError("PERMISSION_DENIED", ""), 403, "PERMISSION_DENIED"},
	} {
		for _, layer := range []int{1, 2} {
			t.Run(test.name+"/layer-"+strconv.Itoa(layer), func(t *testing.T) {
				resolves := 0
				handler := NewHostedHandler(HostedOptions{CoreURL: "http://core.example.invalid", Origin: func(*http.Request) string { return "http://localhost:17891" }, Resolve: func(*http.Request) (HostedSession, error) {
					resolves++
					if resolves == layer {
						return HostedSession{}, test.err
					}
					return HostedSession{ID: "admin", User: client.Identity{ID: "admin", Role: "admin"}}, nil
				}})
				response := httptest.NewRecorder()
				handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "http://localhost:17891/console/api/availability", nil))
				var value map[string]any
				if err := json.Unmarshal(response.Body.Bytes(), &value); err != nil {
					t.Fatal(err)
				}
				if response.Code != test.status || value["code"] != test.code || value["message"] != test.code || len(value) != 2 {
					t.Fatal("session failure classification or redaction changed", response.Code, value)
				}
				if resolves != layer {
					t.Fatal("session validation continued after failure", resolves)
				}
			})
		}
	}
}
