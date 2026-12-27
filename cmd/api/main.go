package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"safedeal/internal/chain"
	"safedeal/internal/config"
	"safedeal/internal/httpapi"
	"safedeal/internal/postgres"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "error", err)
		os.Exit(1)
	}
}
func run() error {
	c, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	if os.Getenv("SAFEDEAL_TEST") == "1" {
		dsn, cleanup, err := postgres.IsolatedURL(startup, c.Database)
		if err != nil {
			return err
		}
		defer cleanup()
		c.Database = dsn
	}
	db, err := postgres.Open(startup, c.Database, c.Network)
	if err != nil {
		return err
	}
	defer db.Close()
	worker, err := chain.New(db, c.RPC, c.Contract)
	if err != nil {
		return err
	}
	go worker.Run(ctx)
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := db.Cleanup(ctx); err != nil {
					slog.Warn("cleanup", "error", err)
				}
			}
		}
	}()
	addr := "127.0.0.1:8080"
	if os.Getenv("SAFEDEAL_TEST") == "1" {
		addr = "127.0.0.1:18080"
	}
	api := http.Server{Addr: addr, Handler: httpapi.New(db, c, worker.Ready, worker.Disputed), ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan error, 1)
	go func() { done <- api.ListenAndServe() }()
	slog.Info("SafeDeal", "docs", "http://"+addr+"/docs/", "client", "http://"+addr)
	select {
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return api.Shutdown(shutdown)
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}
