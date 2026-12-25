package httpapi

import (
	"encoding/json"
	"net/http/httptest"
	"safedeal/internal/config"
	"strings"
	"testing"
)

func TestRoutes(t *testing.T) {
	mux := routes(nil, config.Config{}, func() bool { return false }, nil)
	for path, want := range map[string]int{"/docs/": 200, "/openapi.json": 200, "/api/config": 200, "/api/deals": 503, "/api/deals/0": 404, "/api/deals?account=no": 400} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Errorf("%s: got %d", path, w.Code)
		}
	}
	var doc struct{ Paths map[string]map[string]any }
	if err := json.Unmarshal(spec, &doc); err != nil {
		t.Fatal(err)
	}
	count := 0
	for path, ops := range doc.Paths {
		for method := range ops {
			count++
			req := httptest.NewRequest(strings.ToUpper(method), "/api"+strings.ReplaceAll(path, "{id}", "1"), nil)
			if _, pattern := mux.Handler(req); pattern == "" || pattern == "GET /" {
				t.Fatal(path)
			}
		}
	}
	if count != 12 {
		t.Fatal(count)
	}
}
