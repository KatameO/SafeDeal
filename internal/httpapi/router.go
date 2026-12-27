package httpapi

import (
	"context"
	"github.com/ethereum/go-ethereum/common"
	"net/http"
	"safedeal/internal/config"
	"safedeal/internal/postgres"
	"strconv"
	"time"
)

type LiveCheck func(context.Context, uint64) (bool, error)
type server struct {
	disputed         LiveCheck
	db               *postgres.Store
	address, arbiter string
	ready            func() bool
}

func routes(db *postgres.Store, c config.Config, ready func() bool, disputed LiveCheck) *http.ServeMux {
	s := server{disputed, db, c.Contract, c.Arbiter, ready}
	mux := http.NewServeMux()
	s.register(mux)
	docs(mux)
	mux.Handle("GET /assets/", http.FileServer(http.Dir("dist/web")))
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, "dist/web/index.html") })
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		if db.Ping(r.Context()) != nil || !ready() {
			fail(w, 503, "sync unavailable")
			return
		}
		next, _, err := db.Cursor(r.Context())
		if err != nil {
			dbError(w, err)
			return
		}
		respond(w, 200, map[string]any{"ready": true, "nextBlock": next})
	})
	mux.HandleFunc("GET /api/deals", s.deals)
	mux.HandleFunc("GET /api/deals/{id}", s.deals)
	return mux
}
func New(db *postgres.Store, c config.Config, ready func() bool, disputed LiveCheck) http.Handler {
	mux := routes(db, c, ready, disputed)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		mux.ServeHTTP(w, r.WithContext(ctx))
	})
}
func (s server) deals(w http.ResponseWriter, r *http.Request) {
	account := r.URL.Query().Get("account")
	if account != "" {
		if !common.IsHexAddress(account) {
			fail(w, 400, "invalid account")
			return
		}
		account = common.HexToAddress(account).Hex()
	}
	var id uint64
	if raw := r.PathValue("id"); raw != "" {
		n, err := strconv.ParseUint(raw, 10, 63)
		if err != nil || n == 0 {
			fail(w, 404, "unknown deal")
			return
		}
		id = n
	}
	if !s.ready() {
		fail(w, 503, "sync unavailable")
		return
	}
	list, err := s.db.Deals(r.Context(), id, account)
	if err != nil {
		dbError(w, err)
		return
	}
	if id != 0 {
		if len(list) == 0 {
			fail(w, 404, "unknown deal")
			return
		}
		respond(w, 200, list[0])
		return
	}
	respond(w, 200, list)
}
