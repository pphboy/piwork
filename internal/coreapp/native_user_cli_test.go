package coreapp

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"piwork/internal/cli"
	"piwork/internal/contracts"
)

func TestPrivateUserCLIAgainstRealCore(t *testing.T) {
	_, base, _ := appFixture(t, Options{PrivateInstallation: true})
	addressFile := filepath.Join(t.TempDir(), "credentials", "client.json")
	t.Setenv("PIWORK_CONFIG_PATH", addressFile)
	call := func(args ...string) (int, string, string) {
		t.Helper()
		var stdout, stderr bytes.Buffer
		code := cli.Entry("piwork-cli", append([]string{"--core", base, "--json"}, args...), &stdout, &stderr)
		return code, stdout.String(), stderr.String()
	}
	if code, output, _ := call("status"); code != 5 || !strings.Contains(output, "RUNTIME_NOT_CONFIGURED") || strings.Contains(output, "administrator") {
		t.Fatal("status did not project private readiness", code, output)
	}
	if code, output, diagnostic := call("work", "list"); code != 0 || diagnostic != "" || !strings.Contains(output, `"works"`) {
		t.Fatal("real Core Work list failed", code, output, diagnostic)
	}
	if _, err := os.Stat(addressFile); !os.IsNotExist(err) {
		t.Fatal("private CLI wrote a credential file", err)
	}
	for _, args := range [][]string{{"login"}, {"logout"}, {"desktop", "logout"}, {"whoami"}} {
		if code, _, _ := call(args...); code != 2 {
			t.Fatal("retired route accepted", args, code)
		}
	}

	for _, check := range []struct {
		name, path, origin, host, marker, bearer string
		status                                   int
	}{
		{name: "ordinary browser", path: "/api/v1/works", status: 401},
		{name: "cross origin", path: "/api/v1/works", origin: "https://example.invalid", marker: contracts.CoreClientVersion, status: 403},
		{name: "unrecognized host", path: "/api/v1/works", host: "example.invalid:17871", marker: contracts.CoreClientVersion, status: 403},
		{name: "old bearer", path: "/api/v1/works", bearer: "Bearer retired-token", marker: contracts.CoreClientVersion, status: 401},
		{name: "old account API", path: "/api/v1/admin/users", marker: contracts.CoreClientVersion, status: 404},
	} {
		t.Run(check.name, func(t *testing.T) {
			request, err := http.NewRequest(http.MethodGet, base+check.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			if check.host != "" {
				request.Host = check.host
			}
			if check.origin != "" {
				request.Header.Set("Origin", check.origin)
			}
			if check.marker != "" {
				request.Header.Set(contracts.CoreClientHeader, check.marker)
			}
			if check.bearer != "" {
				request.Header.Set("Authorization", check.bearer)
			}
			response, err := http.DefaultClient.Do(request)
			if err != nil {
				t.Fatal(err)
			}
			defer response.Body.Close()
			if response.StatusCode != check.status {
				t.Fatalf("HTTP %d, want %d", response.StatusCode, check.status)
			}
		})
	}
}
