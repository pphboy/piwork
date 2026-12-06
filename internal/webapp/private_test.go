package webapp

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"
)

func TestPrivateBrowserCancellationIsScoped(t *testing.T) {
	first, closeFirst := context.WithCancel(context.Background())
	second, closeSecond := context.WithCancel(context.Background())
	defer closeSecond()
	request := httptest.NewRequest("PUT", "/_desktop/api/core/admin/runtime", nil)
	one, releaseOne := bindBrowserLifetime(request, &session{lifetime: first})
	defer releaseOne()
	two, releaseTwo := bindBrowserLifetime(request, &session{lifetime: second})
	defer releaseTwo()

	closeFirst()
	select {
	case <-one.Context().Done():
	case <-time.After(time.Second):
		t.Fatal("closed browser context did not cancel its forwarded request")
	}
	if two.Context().Err() != nil {
		t.Fatal("closing one browser interrupted another context")
	}
}
