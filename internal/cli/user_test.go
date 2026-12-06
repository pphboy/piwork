package cli

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"piwork/internal/client"
	"piwork/internal/contracts"
)

func TestHelpAndUsageDoNotReadCredentials(t *testing.T) {
	t.Setenv("PIWORK_CONFIG_PATH", filepath.Join(t.TempDir(), "missing", "credential"))
	for _, args := range [][]string{{"--help"}, {"work", "--help"}, {"work", "packages", "--help"}, {"--json", "work", "create", "--name"}} {
		var out, err bytes.Buffer
		code := runUser(args, &out, &err)
		if len(args) == 4 {
			if code != 2 || strings.Contains(err.String(), "credential") {
				t.Fatal("usage touched credentials", code, err.String())
			}
		} else if code != 0 || !strings.Contains(out.String(), "usage:") {
			t.Fatal("help failed", code, out.String(), err.String())
		}
	}
	for _, args := range [][]string{{"admin", "bootstrap"}, {"config", "set"}, {"users", "list"}} {
		var out, diagnostic bytes.Buffer
		if code := runUser(args, &out, &diagnostic); code != 2 || strings.Contains(diagnostic.String(), "credential") {
			t.Fatal("operator command crossed into the user CLI", args, code, diagnostic.String())
		}
	}
}

func TestPrivateCLIReusesSavedAddressWithoutSendingBearer(t *testing.T) {
	core := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			t.Error("sent the retired platform bearer")
		}
		if r.Header.Get(contracts.CoreClientHeader) != contracts.CoreClientVersion {
			t.Error("missing private Core marker")
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/healthz":
			_, _ = w.Write([]byte(`{"status":"healthy"}`))
		case "/readyz":
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"unavailable","ready":false}`))
		default:
			t.Error("unexpected request", r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer core.Close()
	t.Setenv("PIWORK_CORE_URL", "")
	path := filepath.Join(t.TempDir(), "credentials", "client.json")
	t.Setenv("PIWORK_CONFIG_PATH", path)
	store := client.CredentialStore{Path: path}
	old := client.Credential{Version: 1, CoreURL: core.URL + "/", Token: "old-token",
		ExpiresAt: "2099-01-01T00:00:00Z", User: client.Identity{ID: "user-1", Account: "owner", Role: "user"}}
	if err := store.Save(old); err != nil {
		t.Fatal(err)
	}
	var out, diagnostic bytes.Buffer
	if code := runUser([]string{"status"}, &out, &diagnostic); code != 5 || !strings.Contains(out.String(), "unavailable") {
		t.Fatal("status contract", code, out.String(), diagnostic.String())
	}
	for _, args := range [][]string{{"whoami"}, {"logout"}, {"login", "--account", "owner"}, {"desktop", "logout"}} {
		if code := runUser(args, &out, &diagnostic); code != 2 {
			t.Fatal("retired command did not return usage failure", args, code)
		}
	}
	got, err := store.Load()
	if err != nil || *got != old {
		t.Fatal("address selection or usage changed old file", err)
	}
}

func TestWorkWaitObservesAcceptedOperationWithoutResubmitting(t *testing.T) {
	creates, polls := 0, 0
	core := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Authorization") != "" || r.Header.Get(contracts.CoreClientHeader) != contracts.CoreClientVersion {
			t.Error("Work request did not use private Core admission")
		}
		switch r.URL.Path {
		case "/api/v1/works":
			creates++
			if r.Method != "POST" {
				t.Error("wrong Work method")
			}
			var body map[string]any
			if json.NewDecoder(r.Body).Decode(&body) != nil || body["name"] != "Demo" || body["idempotencyKey"] != "stable-key" {
				t.Error("invalid Work create request", body)
			}
			w.WriteHeader(202)
			json.NewEncoder(w).Encode(map[string]string{"workId": "work-1", "operationId": "operation-1"})
		case "/api/v1/operations/operation-1":
			polls++
			state := "running"
			if polls > 1 {
				state = "succeeded"
			}
			json.NewEncoder(w).Encode(map[string]string{"operationId": "operation-1", "state": state})
		default:
			http.NotFound(w, r)
		}
	}))
	defer core.Close()
	path := filepath.Join(t.TempDir(), "credentials", "client.json")
	t.Setenv("PIWORK_CONFIG_PATH", path)
	if err := (client.CredentialStore{Path: path}).Save(client.Credential{Version: 1,
		CoreURL: core.URL + "/", Token: "work-token", ExpiresAt: "2099-01-01T00:00:00Z",
		User: client.Identity{ID: "user-1", Account: "owner", Role: "user"}}); err != nil {
		t.Fatal(err)
	}
	var out, diagnostic bytes.Buffer
	if code := runUser([]string{"--json", "work", "create", "--name", "Demo", "--idempotency-key", "stable-key", "--wait"}, &out, &diagnostic); code != 0 {
		t.Fatal(code, diagnostic.String())
	}
	if creates != 1 || polls != 2 {
		t.Fatal("Work was resubmitted or not observed", creates, polls)
	}
	var observed map[string]any
	decoder := json.NewDecoder(&out)
	if err := decoder.Decode(&observed); err != nil || observed["state"] != "succeeded" {
		t.Fatal(out.String(), err)
	}
	if err := decoder.Decode(&observed); err == nil {
		t.Fatal("JSON output contains multiple values")
	}
}
