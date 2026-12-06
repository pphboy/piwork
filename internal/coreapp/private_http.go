package coreapp

import (
	"net"
	"net/http"
	"strings"

	"piwork/internal/contracts"
)

func (a *Application) admitPrivateRequest(r *http.Request) (*http.Request, error) {
	if a.Store.OwnerID() == "" {
		return r, nil
	}
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || !net.ParseIP(peer).IsLoopback() {
		return nil, contracts.NewError("PERMISSION_DENIED", "")
	}
	host, port, err := net.SplitHostPort(r.Host)
	if err != nil || (host != "127.0.0.1" && !strings.EqualFold(host, "localhost")) {
		return nil, contracts.NewError("PERMISSION_DENIED", "")
	}
	if local, ok := r.Context().Value(http.LocalAddrContextKey).(net.Addr); ok {
		_, listeningPort, err := net.SplitHostPort(local.String())
		if err != nil || port != listeningPort {
			return nil, contracts.NewError("PERMISSION_DENIED", "")
		}
	}
	if r.Method == http.MethodGet && (r.URL.Path == "/healthz" || r.URL.Path == "/readyz") {
		return r, nil
	}
	// Gateway callers forward an application Origin after checking the
	// browser context. The private request marker is still required here.
	gateway := strings.HasPrefix(r.URL.Path, "/api/v1/service-gateway/")
	if r.Header.Get("Sec-Fetch-Site") != "" || r.Header.Get("Access-Control-Request-Method") != "" ||
		(r.Header.Get("Origin") != "" && !gateway) {
		return nil, contracts.NewError("PERMISSION_DENIED", "")
	}
	if strings.HasPrefix(r.URL.Path, "/control/") && r.URL.Path != "/control/status" {
		// Operator requests are admitted independently by their credential.
		return r, nil
	}
	marker := r.Header.Values(contracts.CoreClientHeader)
	if len(marker) != 1 || marker[0] != contracts.CoreClientVersion {
		return nil, contracts.NewError("AUTHENTICATION_REQUIRED", "")
	}
	if !gateway && r.Header.Get("Authorization") != "" {
		return nil, contracts.NewError("AUTHENTICATION_FAILED", "")
	}
	ctx, err := a.Store.NewOwnerRequest(r.Context())
	if err != nil {
		return nil, err
	}
	return r.WithContext(ctx), nil
}

func (a *Application) userAuthorization(r *http.Request) (string, error) {
	if a.Store.OwnerID() != "" {
		return "", nil
	}
	return bearer(r)
}
