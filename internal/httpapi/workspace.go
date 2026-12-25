package httpapi

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"safedeal/internal/service"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

func (s server) profile(w http.ResponseWriter, r *http.Request, address string) {
	var name string
	if r.Method == "PUT" {
		var body struct{ Name string }
		if !decode(w, r, &body) {
			return
		}
		name = strings.TrimSpace(body.Name)
		if name == "" || utf8.RuneCountInString(name) > 50 {
			fail(w, 400, "expected 1-50 characters")
			return
		}
		err := s.db.Rename(r.Context(), address, name)
		if err != nil {
			dbError(w, err)
			return
		}
	} else {
		var err error
		name, err = s.db.Name(r.Context(), address)
		if err != nil {
			dbError(w, err)
			return
		}
	}
	respond(w, 200, map[string]string{"address": address, "name": name})
}

func (s server) thread(w http.ResponseWriter, r *http.Request, address string) {
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || id == 0 {
		fail(w, 400, "invalid deal")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if !s.ready() {
		fail(w, 503, "sync unavailable")
		return
	}
	deals, err := s.db.Deals(ctx, id, "")
	if err != nil {
		dbError(w, err)
		return
	}
	if len(deals) == 0 {
		fail(w, 404, "unknown deal")
		return
	}
	if !service.CanChat(deals[0], address, s.arbiter) {
		fail(w, 403, "not a participant")
		return
	}
	checkLive := func() bool {
		if address != s.arbiter {
			return true
		}
		active, err := s.disputed(ctx, id)
		if err != nil {
			fail(w, 503, "chain unavailable")
			return false
		}
		if !active {
			fail(w, 403, "dispute closed")
			return false
		}
		return true
	}
	if r.Method == "POST" {
		var input struct{ Body string }
		if !decode(w, r, &input) {
			return
		}
		body := strings.TrimSpace(input.Body)
		if body == "" || utf8.RuneCountInString(body) > 2000 {
			fail(w, 400, "expected 1-2000 characters")
			return
		}
		if !checkLive() {
			return
		}
		key, err := s.db.Post(ctx, id, address, body, address == s.arbiter)
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, 403, "dispute closed")
			return
		}
		if err != nil {
			dbError(w, err)
			return
		}
		respond(w, 201, map[string]int64{"id": key})
		return
	}
	after := int64(0)
	if raw := r.URL.Query().Get("after"); raw != "" {
		after, err = strconv.ParseInt(raw, 10, 63)
		if err != nil || after < 0 {
			fail(w, 400, "invalid cursor")
			return
		}
	}
	messages, err := s.db.Messages(ctx, id, after)
	if err != nil {
		dbError(w, err)
		return
	}
	if checkLive() {
		respond(w, 200, messages)
	}
}

func (s server) register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/me/summary", s.private(s.dashboard))
	mux.HandleFunc("POST /api/auth/challenge", s.challenge)
	mux.HandleFunc("POST /api/auth/login", s.login)
	mux.HandleFunc("POST /api/auth/logout", s.private(s.logout))
	mux.HandleFunc("GET /api/me", s.private(s.profile))
	mux.HandleFunc("PUT /api/me", s.private(s.profile))
	for _, method := range []string{"GET", "POST"} {
		mux.HandleFunc(method+" /api/deals/{id}/messages", s.private(s.thread))
	}
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, r *http.Request) {
		respond(w, 200, map[string]any{"contract": s.address, "arbiter": s.arbiter, "chainId": 31337})
	})
}
func (s server) dashboard(w http.ResponseWriter, r *http.Request, address string) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if !s.ready() {
		fail(w, 503, "sync unavailable")
		return
	}
	deals, err := s.db.Deals(ctx, 0, address)
	if err != nil {
		dbError(w, err)
		return
	}
	respond(w, 200, service.Summarize(deals, address))
}
