package main

import (
	"context"
	"embed"
	"io/fs"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

// The Vite build outputs into backend/web/dist and gets embedded in the binary,
// so the whole app ships as ONE static file (tiny scratch image).
//
//go:embed all:web/dist
var webDist embed.FS

func main() {
	logs := NewLogStore(2000)
	logger := NewLogger(os.Stdout, logs)
	web, _ := fs.Sub(webDist, "web/dist")

	app := &App{store: NewStore(), logs: logs, log: logger, web: web, start: time.Now()}

	// Healthcheck mode for Docker HEALTHCHECK in a scratch image (no curl there).
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		resp, err := http.Get("http://127.0.0.1:" + port() + "/api/health")
		if err != nil || resp.StatusCode != 200 {
			os.Exit(1)
		}
		os.Exit(0)
	}

	srv := &http.Server{
		Addr:              ":" + port(),
		Handler:           app.Routes(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		logger.Info("server started", "component", "app", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server crashed", "component", "app", "error", err.Error())
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	logger.Info("server stopped", "component", "app")
}

func port() string {
	if p := os.Getenv("PORT"); p != "" {
		return p
	}
	return "8080"
}
