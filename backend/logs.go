package main

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"sync"
	"time"
)

// LogEntry is one structured, searchable log record (défi "trois erreurs dans les logs").
type LogEntry struct {
	ID        int64          `json:"id"`
	Time      time.Time      `json:"time"`
	Level     string         `json:"level"`
	Component string         `json:"component"`
	Message   string         `json:"message"`
	RequestID string         `json:"request_id,omitempty"`
	Attrs     map[string]any `json:"attrs,omitempty"`
}

// LogStore keeps the last N entries in memory (ring buffer) for the admin view.
type LogStore struct {
	mu      sync.RWMutex
	entries []LogEntry
	max     int
	next    int64
}

func NewLogStore(max int) *LogStore { return &LogStore{max: max} }

func (l *LogStore) Add(e LogEntry) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.next++
	e.ID = l.next
	l.entries = append(l.entries, e)
	if len(l.entries) > l.max {
		l.entries = l.entries[len(l.entries)-l.max:]
	}
}

type LogFilter struct {
	Level     string // minimum level: DEBUG, INFO, WARN, ERROR
	Component string
	RequestID string
	Query     string
	Limit     int
}

var levelRank = map[string]int{"DEBUG": 0, "INFO": 1, "WARN": 2, "ERROR": 3}

// Search returns newest-first entries matching the filter.
func (l *LogStore) Search(f LogFilter) []LogEntry {
	if f.Limit <= 0 || f.Limit > 500 {
		f.Limit = 100
	}
	minRank := levelRank[strings.ToUpper(f.Level)]
	q := strings.ToLower(f.Query)
	l.mu.RLock()
	defer l.mu.RUnlock()
	out := []LogEntry{}
	for i := len(l.entries) - 1; i >= 0 && len(out) < f.Limit; i-- {
		e := l.entries[i]
		if levelRank[e.Level] < minRank {
			continue
		}
		if f.Component != "" && !strings.EqualFold(e.Component, f.Component) {
			continue
		}
		if f.RequestID != "" && e.RequestID != f.RequestID {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(e.Message+" "+flatten(e.Attrs)), q) {
			continue
		}
		out = append(out, e)
	}
	return out
}

// Stats counts entries per level and the components that produced errors.
func (l *LogStore) Stats() map[string]any {
	l.mu.RLock()
	defer l.mu.RUnlock()
	levels := map[string]int{}
	errComponents := map[string]int{}
	for _, e := range l.entries {
		levels[e.Level]++
		if e.Level == "ERROR" {
			errComponents[e.Component]++
		}
	}
	return map[string]any{"total": len(l.entries), "levels": levels, "error_components": errComponents}
}

func flatten(m map[string]any) string {
	var b strings.Builder
	for k, v := range m {
		b.WriteString(k)
		b.WriteString("=")
		b.WriteString(toString(v))
		b.WriteString(" ")
	}
	return b.String()
}

// teeHandler writes JSON logs to stdout AND keeps them in the LogStore.
type teeHandler struct {
	next  slog.Handler
	store *LogStore
	attrs []slog.Attr
}

func NewLogger(w io.Writer, store *LogStore) *slog.Logger {
	return slog.New(&teeHandler{next: slog.NewJSONHandler(w, &slog.HandlerOptions{Level: slog.LevelDebug}), store: store})
}

func (h *teeHandler) Enabled(ctx context.Context, lvl slog.Level) bool {
	return h.next.Enabled(ctx, lvl)
}

func (h *teeHandler) Handle(ctx context.Context, r slog.Record) error {
	e := LogEntry{Time: r.Time.UTC(), Level: r.Level.String(), Message: r.Message, Component: "app", Attrs: map[string]any{}}
	add := func(a slog.Attr) bool {
		switch a.Key {
		case "component":
			e.Component = a.Value.String()
		case "request_id":
			e.RequestID = a.Value.String()
		default:
			e.Attrs[a.Key] = a.Value.Any()
		}
		return true
	}
	for _, a := range h.attrs {
		add(a)
	}
	r.Attrs(add)
	if rid, ok := ctx.Value(ctxRequestID{}).(string); ok && e.RequestID == "" {
		e.RequestID = rid
	}
	h.store.Add(e)
	return h.next.Handle(ctx, r)
}

func (h *teeHandler) WithAttrs(as []slog.Attr) slog.Handler {
	return &teeHandler{next: h.next.WithAttrs(as), store: h.store, attrs: append(append([]slog.Attr{}, h.attrs...), as...)}
}

func (h *teeHandler) WithGroup(name string) slog.Handler {
	return &teeHandler{next: h.next.WithGroup(name), store: h.store, attrs: h.attrs}
}
