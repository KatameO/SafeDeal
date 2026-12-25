package httpapi

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"safedeal/internal/service"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
)

func respond(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(data)
}
func fail(w http.ResponseWriter, status int, message string) {
	respond(w, status, map[string]string{"error": message})
}
func dbError(w http.ResponseWriter, err error) {
	log.Print(err)
	fail(w, 500, "database error")
}
func decode(w http.ResponseWriter, r *http.Request, target any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	d.DisallowUnknownFields()
	if d.Decode(target) != nil || d.Decode(new(any)) != io.EOF {
		fail(w, 400, "invalid JSON")
		return false
	}
	return true
}
func (s server) challenge(w http.ResponseWriter, r *http.Request) {
	var body struct{ Address string }
	if !decode(w, r, &body) {
		return
	}
	if !common.IsHexAddress(body.Address) {
		fail(w, 400, "invalid address")
		return
	}
	address := common.HexToAddress(body.Address).Hex()
	nonce := rand.Text()
	expires := time.Now().Unix() + 300
	err := s.db.Challenge(r.Context(), nonce, address, expires)
	if err != nil {
		dbError(w, err)
		return
	}
	respond(w, 200, map[string]any{"nonce": nonce, "message": service.LoginMessage(address, nonce), "expires": expires})
}

func (s server) login(w http.ResponseWriter, r *http.Request) {
	var body struct{ Nonce, Signature string }
	if !decode(w, r, &body) {
		return
	}
	address, err := s.db.Consume(r.Context(), body.Nonce)
	if err != nil && err != sql.ErrNoRows {
		dbError(w, err)
		return
	}
	if err != nil || !service.SignedBy(address, body.Nonce, body.Signature) {
		fail(w, 401, "invalid or expired challenge")
		return
	}
	token := rand.Text()
	digest := sha256.Sum256([]byte(token))
	expires := time.Now().Unix() + 3600
	err = s.db.SaveSession(r.Context(), digest[:], address, expires)
	if err != nil {
		dbError(w, err)
		return
	}
	respond(w, 200, map[string]any{"token": token, "address": address, "expires": expires})
}

type privateHandler func(http.ResponseWriter, *http.Request, string)

func tokenHash(r *http.Request) []byte {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok {
		return nil
	}
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}
func (s server) private(next privateHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		address, err := s.db.Session(r.Context(), tokenHash(r))
		if err == sql.ErrNoRows {
			fail(w, 401, "login required")
			return
		}
		if err != nil {
			dbError(w, err)
			return
		}
		next(w, r, address)
	}
}
func (s server) logout(w http.ResponseWriter, r *http.Request, _ string) {
	err := s.db.Logout(r.Context(), tokenHash(r))
	if err != nil {
		dbError(w, err)
		return
	}
	w.WriteHeader(204)
}
