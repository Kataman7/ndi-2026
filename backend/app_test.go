package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func newTestApp() (*App, http.Handler) {
	logs := NewLogStore(100)
	a := &App{
		store: NewStore(),
		logs:  logs,
		log:   NewLogger(io.Discard, logs),
		web:   fstest.MapFS{"index.html": {Data: []byte("<html>spa</html>")}, "assets/app.js": {Data: []byte("js")}},
		start: time.Now(),
	}
	return a, a.Routes()
}

func do(h http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestStoreCRUD(t *testing.T) {
	s := NewStore()
	it, err := s.Create(Item{Title: "  Hello  ", Tags: []string{"Sport"}})
	if err != nil || it.Title != "Hello" {
		t.Fatalf("create: %v %+v", err, it)
	}
	if _, err := s.Create(Item{Title: " "}); err != ErrInvalid {
		t.Fatalf("expected ErrInvalid, got %v", err)
	}
	if got, _ := s.Get(it.ID); got.ID != it.ID {
		t.Fatal("get mismatch")
	}
	if len(s.List("sport")) != 1 {
		t.Fatal("tag search failed")
	}
	if err := s.Delete(it.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.Delete(it.ID); err != ErrNotFound {
		t.Fatal("expected ErrNotFound")
	}
}

func TestItemsAPI(t *testing.T) {
	_, h := newTestApp()
	rec := do(h, "POST", "/api/items", `{"title":"Nouveau","tags":["x"]}`, nil)
	if rec.Code != 201 {
		t.Fatalf("create status %d", rec.Code)
	}
	var it Item
	_ = json.Unmarshal(rec.Body.Bytes(), &it)

	if rec := do(h, "GET", "/api/items/"+it.ID, "", nil); rec.Code != 200 {
		t.Fatalf("get status %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/items?q=nouveau", "", nil); !strings.Contains(rec.Body.String(), "Nouveau") {
		t.Fatal("search failed")
	}
	if rec := do(h, "POST", "/api/items", `{`, nil); rec.Code != 400 {
		t.Fatalf("bad json status %d", rec.Code)
	}
	if rec := do(h, "POST", "/api/items", `{"title":""}`, nil); rec.Code != 422 {
		t.Fatalf("invalid status %d", rec.Code)
	}
	if rec := do(h, "DELETE", "/api/items/"+it.ID, "", nil); rec.Code != 204 {
		t.Fatalf("delete status %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/items/"+it.ID, "", nil); rec.Code != 404 {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/health", "", nil); rec.Code != 200 {
		t.Fatal("health failed")
	}
}

func TestCurlTextMode(t *testing.T) {
	_, h := newTestApp()
	curl := map[string]string{"User-Agent": "curl/8.5.0", "Accept": "*/*"}
	for _, path := range []string{"/", "/api/items", "/api/items/1", "/api/health", "/nope"} {
		rec := do(h, "GET", path, "", curl)
		if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/plain") {
			t.Fatalf("%s: content-type %q", path, ct)
		}
		for _, line := range strings.Split(rec.Body.String(), "\n") {
			if runeLen(line) > termWidth {
				t.Fatalf("%s: line longer than 80 cols: %q", path, line)
			}
		}
	}
	// curl asking for JSON still gets JSON
	rec := do(h, "GET", "/api/items", "", map[string]string{"User-Agent": "curl/8", "Accept": "application/json"})
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatal("curl with Accept json should get json")
	}
	// browsers get the SPA
	rec = do(h, "GET", "/", "", map[string]string{"User-Agent": "Mozilla/5.0", "Accept": "text/html"})
	if !strings.Contains(rec.Body.String(), "spa") {
		t.Fatal("browser should get SPA")
	}
	rec = do(h, "GET", "/some/client/route", "", map[string]string{"User-Agent": "Mozilla/5.0"})
	if !strings.Contains(rec.Body.String(), "spa") {
		t.Fatal("SPA fallback failed")
	}
	rec = do(h, "GET", "/assets/app.js", "", nil)
	if rec.Body.String() != "js" || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Fatal("asset serving failed")
	}
}

func TestWrap(t *testing.T) {
	long := strings.Repeat("a", 200) + " mot " + strings.Repeat("é", 90)
	for _, l := range strings.Split(wrap(long, 80), "\n") {
		if runeLen(l) > 80 {
			t.Fatalf("line too long: %d", runeLen(l))
		}
	}
	if center("x") == "x" || box(strings.Repeat("t", 100)) == "" {
		t.Fatal("helpers")
	}
}

func TestLogsAndFailures(t *testing.T) {
	a, h := newTestApp()
	if rec := do(h, "POST", "/api/debug/fail?kind=db", "", nil); rec.Code != 503 {
		t.Fatalf("db fail status %d", rec.Code)
	}
	if rec := do(h, "POST", "/api/debug/fail", "", nil); rec.Code != 500 {
		t.Fatalf("fail status %d", rec.Code)
	}
	rec := do(h, "POST", "/api/debug/fail?kind=panic", "", nil)
	if rec.Code != 500 || rec.Header().Get("X-Request-ID") == "" {
		t.Fatalf("panic should be recovered with 500 + request id, got %d", rec.Code)
	}
	errs := a.logs.Search(LogFilter{Level: "ERROR"})
	if len(errs) < 3 {
		t.Fatalf("expected error logs, got %d", len(errs))
	}
	if db := a.logs.Search(LogFilter{Component: "db"}); len(db) == 0 || db[0].Attrs["hint"] == nil {
		t.Fatal("db component log missing hint")
	}
	if p := a.logs.Search(LogFilter{Query: "simulated panic"}); len(p) == 0 || p[0].Attrs["stack"] == nil {
		t.Fatal("panic log missing stack")
	}
	rid := errs[0].RequestID
	if rid == "" || len(a.logs.Search(LogFilter{RequestID: rid})) == 0 {
		t.Fatal("request id correlation failed")
	}
	if rec := do(h, "GET", "/api/admin/logs?level=ERROR&component=db", "", nil); !strings.Contains(rec.Body.String(), "database") {
		t.Fatal("logs endpoint")
	}
	if rec := do(h, "GET", "/api/admin/logs/stats", "", nil); !strings.Contains(rec.Body.String(), "error_components") {
		t.Fatal("stats endpoint")
	}
}

func TestLogRingBuffer(t *testing.T) {
	l := NewLogStore(3)
	for i := 0; i < 5; i++ {
		l.Add(LogEntry{Level: "INFO", Message: "m"})
	}
	if got := l.Search(LogFilter{}); len(got) != 3 || got[0].ID != 5 {
		t.Fatalf("ring buffer: %+v", got)
	}
}

func mcpCall(t *testing.T, h http.Handler, body string) map[string]any {
	t.Helper()
	rec := do(h, "POST", "/mcp", body, map[string]string{"Content-Type": "application/json"})
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("mcp response not json: %s", rec.Body.String())
	}
	return out
}

func TestMCP(t *testing.T) {
	_, h := newTestApp()
	init := mcpCall(t, h, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}`)
	if init["result"].(map[string]any)["protocolVersion"] != mcpProtocolVersion {
		t.Fatal("initialize")
	}
	if rec := do(h, "POST", "/mcp", `{"jsonrpc":"2.0","method":"notifications/initialized"}`, nil); rec.Code != 202 {
		t.Fatalf("notification status %d", rec.Code)
	}
	tools := mcpCall(t, h, `{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if len(tools["result"].(map[string]any)["tools"].([]any)) != 4 {
		t.Fatal("tools/list")
	}
	res := mcpCall(t, h, `{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"create_item","arguments":{"title":"Via MCP","tags":["ai"]}}}`)
	if !strings.Contains(toString(res["result"]), "Via MCP") {
		t.Fatalf("create_item: %v", res)
	}
	res = mcpCall(t, h, `{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_items","arguments":{"query":"mcp"}}}`)
	if !strings.Contains(toString(res["result"]), "Via MCP") {
		t.Fatal("list_items")
	}
	res = mcpCall(t, h, `{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"get_item","arguments":{"id":"999"}}}`)
	if res["result"].(map[string]any)["isError"] != true {
		t.Fatal("get_item missing should be isError")
	}
	res = mcpCall(t, h, `{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"search_logs","arguments":{"component":"mcp"}}}`)
	if res["result"] == nil {
		t.Fatal("search_logs")
	}
	if res := mcpCall(t, h, `{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"nope"}}`); res["error"] == nil {
		t.Fatal("unknown tool should error")
	}
	if res := mcpCall(t, h, `{"jsonrpc":"2.0","id":8,"method":"bogus"}`); res["error"] == nil {
		t.Fatal("unknown method should error")
	}
	if res := mcpCall(t, h, `{"jsonrpc":"2.0","id":9,"method":"ping"}`); res["result"] == nil {
		t.Fatal("ping")
	}
	if rec := do(h, "POST", "/mcp", `not json`, nil); rec.Code != 400 {
		t.Fatal("parse error should be 400")
	}
	if rec := do(h, "GET", "/mcp", "", nil); rec.Code != 405 {
		t.Fatal("GET /mcp should be 405")
	}
}
