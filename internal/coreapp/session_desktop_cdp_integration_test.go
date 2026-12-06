//go:build integration

package coreapp

import (
	"context"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestNativeDesktopNewSessionWithoutPlaywright(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node is required for the CDP integration driver")
	}
	_, source, _, _ := runtime.Caller(0)
	repo := filepath.Join(filepath.Dir(source), "..", "..")
	browser := os.Getenv("PIWORK_TEST_BROWSER_BIN")
	if browser == "" {
		browser, _ = exec.LookPath("chromium-browser")
	}
	if browser == "" {
		lookup := exec.Command(node, "-e", "process.stdout.write(require('@playwright/test').chromium.executablePath())")
		lookup.Dir = repo
		output, err := lookup.Output()
		if err != nil {
			t.Skip("Chromium is required for the CDP integration driver")
		}
		browser = string(output)
	}
	if _, err := os.Stat(browser); err != nil {
		t.Skip("Chromium is required for the CDP integration driver")
	}
	binary := os.Getenv("PIWORK_TEST_CLI_BINARY")
	if binary == "" {
		binary = filepath.Join(repo, "dist", "go", "piwork-cli")
	}
	if _, err := os.Stat(binary); err != nil {
		t.Skip("build the Desktop CLI for the CDP integration driver")
	}
	_, base, _, workID, ctx := nativeApplyFixtureMode(t, false, true)
	preferences := filepath.Join(t.TempDir(), "client.json")
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	listener.Close()
	desktop := exec.Command(binary, "--core", base, "desktop", "--port", strconv.Itoa(port), "--no-open")
	desktop.Env = append(os.Environ(), "PIWORK_CONFIG_PATH="+preferences, "DISPLAY=", "WAYLAND_DISPLAY=")
	desktop.Stdout, desktop.Stderr = io.Discard, io.Discard
	if err := desktop.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = desktop.Process.Kill(); _ = desktop.Wait() })
	origin := "http://desktop.localhost:" + strconv.Itoa(port)
	for {
		req, _ := http.NewRequestWithContext(ctx, "GET", origin+"/", nil)
		response, getErr := (&http.Client{Timeout: time.Second}).Do(req)
		if getErr == nil {
			response.Body.Close()
			if response.StatusCode == http.StatusOK {
				break
			}
		}
		select {
		case <-ctx.Done():
			t.Fatal("Desktop failed to start", ctx.Err())
		case <-time.After(100 * time.Millisecond):
		}
	}
	script := filepath.Join(repo, "apps", "desktop-webui", "test", "session-real-cdp.mjs")
	driveCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	driver := exec.CommandContext(driveCtx, node, script, origin, workID, browser)
	driver.Env = append(os.Environ(), "PATH=/usr/bin:/bin")
	output, err := driver.CombinedOutput()
	if err != nil {
		t.Fatalf("real Desktop Session test failed: %v: %s", err, output)
	}
	t.Log(strings.TrimSpace(string(output)))
}
