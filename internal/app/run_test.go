package app

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"piwork/internal/consoleassets"
	"piwork/internal/coreapp"
)

type lockedOutput struct {
	mu   sync.Mutex
	data bytes.Buffer
}

func (w *lockedOutput) Write(data []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.data.Write(data)
}
func (w *lockedOutput) text() string { w.mu.Lock(); defer w.mu.Unlock(); return w.data.String() }

func TestUnifiedHelpVersionAndWrongUserCommandsHaveNoStartupEffects(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	for _, args := range [][]string{{"--help"}, {"--version"}, {"login"}, {"chat", "synthetic-work"}} {
		var out, stderr bytes.Buffer
		code := Run(context.Background(), args, &out, &stderr)
		if args[0] == "login" || args[0] == "chat" {
			if code != 2 || !strings.Contains(stderr.String(), "piwork-cli") {
				t.Fatal("wrong user entry accepted", code)
			}
		} else if code != 0 {
			t.Fatal("help/version failed", args, code)
		}
		if strings.Contains(out.String(), "setup link") {
			t.Fatal("help still advertises the removed setup link command")
		}
		if args[0] == "--help" {
			for _, removed := range []string{"7172", "mTLS"} {
				if strings.Contains(out.String(), removed) {
					t.Fatal("help still describes the internal Agent RPC", removed)
				}
			}
			for _, option := range []string{"--ui-port", "--core-port", "--data-dir"} {
				if !strings.Contains(out.String(), option) {
					t.Fatal("help lost a startup option", option)
				}
			}
			for _, stale := range []string{"PIWORK_ADMIN_", "Configure users", "accept local and remote"} {
				if strings.Contains(out.String(), stale) {
					t.Fatal("help still advertises the retired access mode", stale)
				}
			}
			for _, guidance := range []string{"127.0.0.1", "authorized forwarding", "configure a model"} {
				if !strings.Contains(out.String(), guidance) {
					t.Fatal("help lost private installation guidance", guidance)
				}
			}
		}
	}
	directory, _ := defaultDirectory()
	if _, err := os.Stat(directory); !os.IsNotExist(err) {
		t.Fatal("help/version opened the installation")
	}
}

func TestStartupRejectsInvalidOptionsBeforeCreatingData(t *testing.T) {
	for _, extra := range [][]string{{"--agent-image", "fixture/agent:override"}, {"--agent-image=fixture/agent:override"}, {"--listen", "invalid"}, {"--core-listen", "invalid"}, {"--listen", "127.0.0.1:1", "--listen", "127.0.0.1:2"}, {"--public-origin", "http://invalid/path"}, {"--tls-cert", "missing"}, {"--service-ports", "1-65535"}, {"--service-ports", "7000-7200"}} {
		directory := filepath.Join(t.TempDir(), "uncreated")
		args := append([]string{"--data-dir", directory}, extra...)
		if code := Run(context.Background(), args, io.Discard, io.Discard); code != 2 {
			t.Fatal("invalid startup accepted", extra, code)
		}
		if _, err := os.Stat(directory); !os.IsNotExist(err) {
			t.Fatal("invalid startup created data")
		}
	}
}

func TestBrowserOriginNeverPrintsUnspecifiedAddressAndFormatsIPv6(t *testing.T) {
	if value := browserOrigin(coreapp.ListenAddress{Host: "::1", Port: 17891}); value != "http://[::1]:17891" {
		t.Fatal("IPv6 URL invalid", value)
	}
	for _, host := range []string{"0.0.0.0", "::"} {
		value := browserOrigin(coreapp.ListenAddress{Host: host, Port: 17891})
		if strings.Contains(value, "0.0.0.0") || strings.Contains(value, "[::]") {
			t.Fatal("unspecified browser link", value)
		}
	}
}

func TestNoArgumentsStartsOnePersistentApplicationAndReleasesItsLock(t *testing.T) {
	reservation, err := net.Listen("tcp", "0.0.0.0:17891")
	if err != nil {
		t.Skip("default port 17891 belongs to another process")
	}
	_ = reservation.Close()
	coreReservation, err := net.Listen("tcp", "127.0.0.1:17871")
	if err != nil {
		t.Skip("default Core port 17871 belongs to another process")
	}
	_ = coreReservation.Close()
	config := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", config)
	for _, name := range []string{"PIWORK_ADMIN_ACCOUNT", "PIWORK_ADMIN_PASSWORD"} {
		t.Setenv(name, "")
		_ = os.Unsetenv(name)
	}
	t.Setenv("PIWORK_LISTEN", "invalid-obsolete-listen")
	t.Setenv("DISPLAY", "")
	t.Setenv("WAYLAND_DISPLAY", "")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var out, stderr lockedOutput
	done := make(chan int, 1)
	go func() {
		done <- RunWithRPCListener(ctx, nil, &out, &stderr, func() (net.Listener, error) { return net.Listen("tcp4", "0.0.0.0:0") }, consoleassets.FS)
	}()
	var origin string
	for i := 0; i < 200 && origin == ""; i++ {
		for _, line := range strings.Split(out.text(), "\n") {
			var event struct {
				Event string `json:"event"`
				URL   string `json:"url"`
			}
			if json.Unmarshal([]byte(line), &event) == nil && event.Event == "app.listening" {
				origin = event.URL
				break
			}
		}
		if origin == "" {
			select {
			case code := <-done:
				t.Fatal("default startup failed", code, stderr.text())
			default:
				time.Sleep(10 * time.Millisecond)
			}
		}
	}
	if origin == "" {
		t.Fatal("default startup did not open its listener")
	}
	httpClient := &http.Client{Transport: &http.Transport{Proxy: nil}, Timeout: 3 * time.Second}
	for _, path := range []string{"/healthz", "/setup"} {
		response, err := httpClient.Get(origin + path)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode != 200 {
			t.Fatal("uninitialized browser/health unavailable", path, response.StatusCode)
		}
	}
	directory := filepath.Join(config, "piwork", "server")
	if code := Run(context.Background(), []string{"--data-dir", directory, "--ui-port", "7170"}, io.Discard, io.Discard); code != 1 {
		t.Fatal("second Core owner accepted", code)
	}
	cancel()
	select {
	case code := <-done:
		if code != 0 {
			t.Fatal("unconfigured shutdown failed", code)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("shutdown exceeded expected empty-install budget")
	}
	if strings.Contains(out.text(), "#setup=") || strings.Contains(out.text(), "First-time setup:") {
		t.Fatal("startup still issues an installer authorization link")
	}
	core, err := coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
	if err != nil {
		t.Fatal("shutdown retained the installation lock", err)
	}
	if err := core.Close(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestBoundCoreCanCloseBeforeServingAndReleaseInstallation(t *testing.T) {
	directory := t.TempDir()
	core, err := coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
	if err != nil {
		t.Fatal(err)
	}
	bound, err := core.Bind(coreapp.ListenAddress{Host: "127.0.0.1", Port: 0})
	if err != nil {
		t.Fatal(err)
	}
	if err := core.Close(context.Background()); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", bound.Address())
	if err != nil {
		t.Fatal("failed startup retained listener", err)
	}
	_ = listener.Close()
	core, err = coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
	if err != nil {
		t.Fatal("failed startup retained data lock", err)
	}
	_ = core.Close(context.Background())
}

func TestMissingBrowserOpenerKeepsManualAccessGuidance(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	var stderr bytes.Buffer
	openBrowser(context.Background(), "http://192.0.2.1:17891", &stderr)
	if !strings.Contains(stderr.String(), "Open http://192.0.2.1:17891 manually") {
		t.Fatal("missing browser opener lost server URL guidance")
	}
}

func TestPrivateStartupIgnoresRetiredAdministratorEnvironment(t *testing.T) {
	t.Setenv("PIWORK_ADMIN_ACCOUNT", "retired-account-fixture")
	t.Setenv("PIWORK_ADMIN_PASSWORD", "short")
	ui, api := freePort(t), freePort(t)
	root := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	var log lockedOutput
	done := make(chan int, 1)
	go func() {
		done <- run(ctx, []string{"--data-dir", root, "--ui-port", ui, "--core-port", api}, io.Discard, &log,
			func() (net.Listener, error) { return net.Listen("tcp4", "127.0.0.1:0") }, true, nil)
	}()
	defer func() {
		cancel()
		select {
		case code := <-done:
			if code != 0 {
				t.Log("private startup exit", code, log.text())
			}
		case <-time.After(12 * time.Second):
			t.Error("private startup did not shut down")
		}
	}()
	client := &http.Client{Timeout: 500 * time.Millisecond}
	url := "http://127.0.0.1:" + ui + "/_desktop/api/session"
	deadline := time.Now().Add(6 * time.Second)
	for time.Now().Before(deadline) {
		res, err := client.Get(url)
		if err == nil {
			data, _ := io.ReadAll(res.Body)
			res.Body.Close()
			if res.StatusCode == http.StatusOK {
				if strings.Contains(string(data), "retired-account-fixture") || !strings.Contains(string(data), "/#/core/setup") || strings.Contains(log.text(), "short") {
					t.Fatal("legacy environment became user configuration")
				}
				return
			}
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("private setup did not start", log.text())
}

func TestEitherListenerConflictClosesPartialStartup(t *testing.T) {
	for _, occupied := range []string{"browser", "core", "rpc"} {
		t.Run(occupied, func(t *testing.T) {
			occupiedAddress := "127.0.0.1:0"
			listener, err := net.Listen("tcp", occupiedAddress)
			if err != nil {
				t.Fatal(err)
			}
			defer listener.Close()
			directory := t.TempDir()
			ui, coreAddress := freePort(t), freePort(t)
			if occupied == "browser" {
				ui = strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)
			} else if occupied == "core" {
				coreAddress = strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)
			}
			var out, diagnostic bytes.Buffer
			var rpcAddress string
			acquire := func() (net.Listener, error) {
				address := "127.0.0.1:0"
				if occupied == "rpc" {
					address = listener.Addr().String()
				}
				bound, err := net.Listen("tcp4", address)
				if err == nil {
					rpcAddress = bound.Addr().String()
				}
				return bound, err
			}
			code := RunWithRPCListener(context.Background(), []string{"--ui-port", ui, "--core-port", coreAddress, "--data-dir", directory}, &out, &diagnostic, acquire)
			if code != 1 || strings.Contains(out.String(), "app.listening") {
				t.Fatal("partial startup published", code, out.String())
			}
			core, err := coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
			if err != nil {
				t.Fatal("failure retained data lock", err)
			}
			_ = core.Close(context.Background())
			if rpcAddress != "" {
				released, err := net.Listen("tcp4", rpcAddress)
				if err != nil {
					t.Fatal("startup rollback retained RPC listener", err)
				}
				released.Close()
			}
		})
	}
}

func TestRPCProductionDefaultsAndFixtureOptionsStaySeparate(t *testing.T) {
	listen, advertise := rpcAddresses(nil)
	if listen != "0.0.0.0:7172" || advertise != "piwork-core:7172" {
		t.Fatal("production RPC defaults changed")
	}
	listen, advertise = rpcAddresses(func() (net.Listener, error) { return nil, nil })
	if listen != "" || advertise != "" {
		t.Fatal("fixture must derive advertise from its real listener")
	}
	for _, args := range [][]string{{"--rpc-port", "1234"}, {"--test-rpc-port", "1234"}, {"--fixture", "true"}} {
		if Run(context.Background(), args, io.Discard, io.Discard) != 2 {
			t.Fatal("product accepted fixture-only option")
		}
	}
}

func TestBackendOriginUsesConcreteSameMachineAddress(t *testing.T) {
	for host, expected := range map[string]string{"0.0.0.0": "http://127.0.0.1:17871", "::": "http://[::1]:17871", "192.0.2.1": "http://192.0.2.1:17871"} {
		if actual := backendOrigin(coreapp.ListenAddress{Host: host, Port: 17871}); actual != expected {
			t.Fatal(actual, expected)
		}
	}
}

func TestEitherServingExitWithdrawsBothEntriesAndReleasesLock(t *testing.T) {
	for _, failing := range []string{"browser", "core"} {
		t.Run(failing, func(t *testing.T) {
			directory := t.TempDir()
			core, err := coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
			if err != nil {
				t.Fatal(err)
			}
			address, err := core.Listen(coreapp.ListenAddress{Host: "127.0.0.1", Port: 0})
			if err != nil {
				t.Fatal(err)
			}
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })}
			browserDone := make(chan error, 1)
			go func() { browserDone <- server.Serve(listener) }()
			result := make(chan int, 1)
			go func() { result <- awaitApplication(context.Background(), core, nil, server, browserDone, io.Discard) }()
			if failing == "browser" {
				_ = listener.Close()
			} else {
				_ = core.Close(context.Background())
			}
			select {
			case code := <-result:
				if code != 1 {
					t.Fatal("abnormal serving exit reported success", code)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("supervisor did not finish")
			}
			for _, endpoint := range []string{listener.Addr().String(), address.Address()} {
				connection, err := net.DialTimeout("tcp", endpoint, 100*time.Millisecond)
				if err == nil {
					connection.Close()
					t.Fatal("other listener survived", failing, endpoint)
				}
			}
			reopened, err := coreapp.New(context.Background(), coreapp.Options{DataDirectory: directory})
			if err != nil {
				t.Fatal("installation lock leaked", err)
			}
			_ = reopened.Close(context.Background())
		})
	}
}

func TestCancelledStartupDoesNotAdvertiseListeners(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	var out bytes.Buffer
	code := Run(ctx, []string{"--data-dir", t.TempDir()}, &out, io.Discard)
	if code != 0 || strings.Contains(out.String(), "app.listening") {
		t.Fatal("cancelled startup published readiness", code)
	}
}

func freePort(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	return strconv.Itoa(l.Addr().(*net.TCPAddr).Port)
}
func TestThreeOptionsRejectOldCommandsAndMalformedValues(t *testing.T) {
	for _, args := range [][]string{
		{"serve"}, {"status"}, {"admin"}, {"config"}, {"skills"}, {"packages"}, {"operation"}, {"help"},
		{"--help", "serve"}, {"--version", "--data-dir", "secret"},
		{"--ui-port", "0"}, {"--ui-port", "-1"}, {"--ui-port", "65536"}, {"--ui-port", "+80"}, {"--ui-port", "1.5"},
		{"--ui-port", "7172"}, {"--core-port", "7172"}, {"--core-port", "17891"},
		{"--ui-port=1234", "--ui-port", "1235"}, {"--data-dir="}, {"--data-dir"}, {"--no-open"},
		{"--docker-host", "secret"}, {"--agent-grpc-listen", "secret"}, {"--public-origin", "secret"},
	} {
		t.Run(strings.Join(args, " "), func(t *testing.T) {
			root := t.TempDir()
			t.Setenv("XDG_CONFIG_HOME", root)
			var out, diagnostic bytes.Buffer
			if code := Run(context.Background(), args, &out, &diagnostic); code != 2 {
				t.Fatalf("exit=%d", code)
			}
			if strings.Contains(diagnostic.String(), "secret") || out.Len() != 0 {
				t.Fatal("invalid options leaked values")
			}
			entries, _ := os.ReadDir(root)
			if len(entries) != 0 {
				t.Fatal("invalid options created files")
			}
		})
	}
	options, err := parseStartup([]string{"--ui-port=65535", "--core-port", "1", "--data-dir", "status"})
	if err != nil || options.uiPort != 65535 || options.corePort != 1 || options.directory != "status" {
		t.Fatal(options, err)
	}
}

// The maintenance contract treats parsing, deprecated environment inputs and
// diagnostic privacy as one boundary. None of these checks opens an install.
func TestStartupDefaultsAndExplicitValuesIgnoreDeprecatedEnvironment(t *testing.T) {
	for _, key := range []string{
		"PIWORK_LISTEN", "PIWORK_CORE_LISTEN", "PIWORK_UI_PORT", "PIWORK_CORE_PORT",
		"PIWORK_DATA_DIR", "PIWORK_MODEL_PROVIDER", "PIWORK_MODEL", "PIWORK_API_KEY",
		"PIWORK_AGENT_IMAGE", "PIWORK_PACKAGE_HELPER_IMAGE", "PIWORK_FILE_HELPER_IMAGE",
		"PIWORK_SNAPSHOT_HELPER_IMAGE",
	} {
		t.Setenv(key, "synthetic-obsolete-secret")
	}
	defaults, err := parseStartup(nil)
	if err != nil || defaults.uiPort != 17891 || defaults.corePort != 17871 || defaults.directory != "" {
		t.Fatal("deprecated environment changed startup defaults")
	}
	explicit, err := parseStartup([]string{"--ui-port=17892", "--core-port=17872", "--data-dir=synthetic-install"})
	if err != nil || explicit.uiPort != 17892 || explicit.corePort != 17872 || explicit.directory != "synthetic-install" {
		t.Fatal("explicit three-option configuration was not preserved")
	}
}

func TestDuplicateStartupOptionsNeverEchoSyntheticValues(t *testing.T) {
	const secret = "synthetic-private-value-not-for-diagnostics"
	for index, args := range [][]string{
		{"--data-dir", secret, "--data-dir=other"},
		{"--core-port", "17872", "--core-port=" + secret},
		{"--ui-port", "17892", "--ui-port=" + secret},
		{"--unknown=" + secret},
		{"--ui-port=" + secret},
		{"--core-port=" + secret},
	} {
		var stdout, stderr bytes.Buffer
		if code := Run(context.Background(), args, &stdout, &stderr); code != 2 {
			t.Fatalf("case %d: invalid option accepted", index)
		}
		if stdout.Len() != 0 || strings.Contains(stderr.String(), secret) {
			t.Fatalf("case %d: option value entered output", index)
		}
	}
}
