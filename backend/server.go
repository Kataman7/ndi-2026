package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
)

type App struct {
	store *Store
	logs  *LogStore
	log   *slog.Logger
	web   fs.FS // built frontend (may be empty)
	start time.Time
}

type ctxRequestID struct{}

func (a *App) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", a.handleHealth)
	mux.HandleFunc("GET /api/items", a.handleListItems)
	mux.HandleFunc("POST /api/items", a.handleCreateItem)
	mux.HandleFunc("GET /api/items/{id}", a.handleGetItem)
	mux.HandleFunc("DELETE /api/items/{id}", a.handleDeleteItem)
	mux.HandleFunc("GET /api/admin/logs", a.handleLogs)
	mux.HandleFunc("GET /api/admin/logs/stats", a.handleLogStats)
	mux.HandleFunc("POST /api/debug/fail", a.handleFail) // demo: produce an error on purpose
	mux.HandleFunc("/mcp", a.handleMCP)
	mux.HandleFunc("/", a.handleFrontend)
	return a.middleware(mux)
}

// ---------- middleware: request id, access log, panic recovery ----------

type statusWriter struct {
	http.ResponseWriter
	status int
	bytes  int
}

func (s *statusWriter) WriteHeader(c int) { s.status = c; s.ResponseWriter.WriteHeader(c) }
func (s *statusWriter) Write(b []byte) (int, error) {
	if s.status == 0 {
		s.status = 200
	}
	n, err := s.ResponseWriter.Write(b)
	s.bytes += n
	return n, err
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (a *App) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rid := r.Header.Get("X-Request-ID")
		if rid == "" {
			rid = newID()
		}
		w.Header().Set("X-Request-ID", rid)
		ctx := context.WithValue(r.Context(), ctxRequestID{}, rid)
		r = r.WithContext(ctx)
		sw := &statusWriter{ResponseWriter: w}
		begin := time.Now()

		defer func() {
			if rec := recover(); rec != nil {
				a.log.ErrorContext(ctx, "panic recovered", "component", componentFor(r.URL.Path),
					"panic", toString(rec), "stack", string(debug.Stack()), "method", r.Method, "path", r.URL.Path)
				if sw.status == 0 {
					writeJSON(sw, http.StatusInternalServerError, map[string]string{"error": "internal error", "request_id": rid})
				}
			}
			lvl := slog.LevelInfo
			if sw.status >= 500 {
				lvl = slog.LevelError
			} else if sw.status >= 400 {
				lvl = slog.LevelWarn
			}
			if strings.HasPrefix(r.URL.Path, "/api/admin/logs") && lvl == slog.LevelInfo {
				return // don't flood logs with the log viewer polling itself
			}
			a.log.Log(ctx, lvl, "request", "component", "http", "method", r.Method, "path", r.URL.Path,
				"status", sw.status, "duration_ms", time.Since(begin).Milliseconds(), "bytes", sw.bytes, "ua", r.UserAgent())
		}()
		next.ServeHTTP(sw, r)
	})
}

func componentFor(path string) string {
	switch {
	case strings.HasPrefix(path, "/mcp"):
		return "mcp"
	case strings.HasPrefix(path, "/api"):
		return "api"
	default:
		return "web"
	}
}

// ---------- handlers ----------

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (a *App) handleHealth(w http.ResponseWriter, r *http.Request) {
	h := map[string]any{"status": "ok", "uptime_s": int(time.Since(a.start).Seconds()), "items": len(a.store.List(""))}
	if isTerminal(r) {
		writeText(w, 200, "status: ok\nuptime: "+strconv.Itoa(h["uptime_s"].(int))+"s\n")
		return
	}
	writeJSON(w, 200, h)
}

func (a *App) handleListItems(w http.ResponseWriter, r *http.Request) {
	items := a.store.List(r.URL.Query().Get("q"))
	if isTerminal(r) {
		writeText(w, 200, renderItemsText(items))
		return
	}
	writeJSON(w, 200, items)
}

func (a *App) handleGetItem(w http.ResponseWriter, r *http.Request) {
	it, err := a.store.Get(r.PathValue("id"))
	if err != nil {
		a.notFound(w, r)
		return
	}
	if isTerminal(r) {
		writeText(w, 200, renderItemText(it))
		return
	}
	writeJSON(w, 200, it)
}

func (a *App) handleCreateItem(w http.ResponseWriter, r *http.Request) {
	var in Item
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
		writeJSON(w, 400, map[string]string{"error": "invalid JSON"})
		return
	}
	it, err := a.store.Create(in)
	if err != nil {
		writeJSON(w, 422, map[string]string{"error": err.Error()})
		return
	}
	a.log.InfoContext(r.Context(), "item created", "component", "api", "item_id", it.ID)
	writeJSON(w, 201, it)
}

func (a *App) handleDeleteItem(w http.ResponseWriter, r *http.Request) {
	if err := a.store.Delete(r.PathValue("id")); err != nil {
		a.notFound(w, r)
		return
	}
	w.WriteHeader(204)
}

func (a *App) notFound(w http.ResponseWriter, r *http.Request) {
	if isTerminal(r) {
		writeText(w, 404, "404 - introuvable\n")
		return
	}
	writeJSON(w, 404, map[string]string{"error": "not found"})
}

func (a *App) handleLogs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	entries := a.logs.Search(LogFilter{Level: q.Get("level"), Component: q.Get("component"), RequestID: q.Get("request_id"), Query: q.Get("q"), Limit: limit})
	writeJSON(w, 200, entries)
}

func (a *App) handleLogStats(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, a.logs.Stats())
}

// handleFail lets you demo the log pipeline: ?kind=error|panic|db
func (a *App) handleFail(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Query().Get("kind") {
	case "panic":
		panic("simulated panic in demo handler")
	case "db":
		err := errors.New("connection refused: db:5432")
		a.log.ErrorContext(r.Context(), "database unreachable", "component", "db", "error", err.Error(), "hint", "check DB container / DATABASE_URL")
		writeJSON(w, 503, map[string]string{"error": "database unavailable"})
	default:
		a.log.ErrorContext(r.Context(), "simulated failure", "component", "api", "error", "demo error", "hint", "triggered from /api/debug/fail")
		writeJSON(w, 500, map[string]string{"error": "simulated failure"})
	}
}

// handleFrontend serves the embedded SPA, or the terminal page for curl.
func (a *App) handleFrontend(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/" && isTerminal(r) {
		writeText(w, 200, renderHomeText(a.store.List("")))
		return
	}
	if isTerminal(r) {
		a.notFound(w, r)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/")
	if path != "" {
		if f, err := fs.Stat(a.web, path); err == nil && !f.IsDir() {
			if strings.HasPrefix(path, "assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			http.ServeFileFS(w, r, a.web, path)
			return
		}
	}
	// SPA fallback
	if _, err := fs.Stat(a.web, "index.html"); err != nil {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<!doctype html><meta charset=utf-8><title>NDI</title><p>API up. Frontend not built yet: <code>make build</code>.</p>"))
		return
	}
	http.ServeFileFS(w, r, a.web, "index.html")
}
