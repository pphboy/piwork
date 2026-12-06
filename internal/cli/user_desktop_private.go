package cli

import (
	"context"
	"errors"
	"net/http"
	"time"

	"piwork/internal/client"
)

func (d *nativeDesktop) verifyPrivateOwner(ctx context.Context) {
	d.mu.Lock()
	coreURL, generation := d.identity.coreURL, d.identity.generation
	d.mu.Unlock()
	api, err := d.client(coreURL, "")
	var owner client.Identity
	if err == nil {
		read, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		err = api.Request(read, http.MethodGet, "/api/v1/me", nil, &owner)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if generation != d.identity.generation || ctx.Err() != nil {
		return
	}
	if err != nil || owner.ID == "" {
		var failure *client.APIError
		if errors.As(err, &failure) && (failure.Status == http.StatusUnauthorized || failure.Status == http.StatusForbidden) {
			if d.identity.credential != nil {
				d.revokeLocked()
			}
			d.identity.errorCode = "CORE_ACCESS_REQUIRED"
			return
		}
		if d.identity.checked {
			d.cancelPlatformAccessLocked()
		}
		d.identity.checked = false
		d.identity.offline = true
		d.identity.errorCode = "CORE_UNAVAILABLE"
		return
	}
	if record := d.identity.credential; record != nil && record.User.ID != owner.ID {
		d.revokeLocked()
	}
	if d.identity.credential == nil {
		d.identity.credential = &client.Credential{CoreURL: coreURL, User: owner}
	}
	d.identity.checked = true
	d.identity.offline = false
	d.identity.errorCode = ""
	d.identity.lastKnown = &owner
	d.identity.lastConfirmed = time.Now().UTC().Format(time.RFC3339Nano)
}
