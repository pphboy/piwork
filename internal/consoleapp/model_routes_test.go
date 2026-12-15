package consoleapp

import "testing"

func TestModelManagementProxyRoutesRemainBounded(t *testing.T) {
	for _, test := range []struct {
		method, path string
		allowed      bool
	}{
		{"GET", "/model-providers", true}, {"POST", "/model-providers", true}, {"PATCH", "/model-providers/provider-fixture-00001", true},
		{"POST", "/model-providers/provider-fixture-00001/models", true}, {"POST", "/models/model-fixture-00001/disable", true}, {"DELETE", "/models/model-fixture-00001", true},
		{"POST", "/model-tests", true}, {"GET", "/model-tests", false}, {"PUT", "/model-providers", false}, {"GET", "/model-providers/%2Fprivate", false}, {"POST", "/models/model-fixture-00001/arbitrary", false},
	} {
		if got := consoleAllowedAdmin(test.method, test.path); got != test.allowed {
			t.Fatalf("%s %s allowed=%v", test.method, test.path, got)
		}
	}
}
