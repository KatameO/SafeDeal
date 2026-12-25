package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"safedeal/internal/config"
	"safedeal/internal/domain"
	"safedeal/internal/postgres"
)

func TestHTTPWithPostgres(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	isolated, cleanup, err := postgres.IsolatedURL(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer cleanup()
	db, err := postgres.Open(ctx, isolated, "demo")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ready := true
	handler := New(db, config.Config{}, func() bool { return ready }, nil)
	var token string
	call := func(method, path, body string, want int) map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		r := httptest.NewRequest(method, "/api"+path, strings.NewReader(body))
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: got %d: %s", method, path, w.Code, w.Body.String())
		}
		var data map[string]any
		if strings.HasPrefix(w.Body.String(), "{") {
			if err := json.Unmarshal(w.Body.Bytes(), &data); err != nil {
				t.Fatal(err)
			}
		}
		return data
	}
	call("GET", "/health", "", 200)
	call("GET", "/me", "", 401)
	call("POST", "/auth/challenge", "{}", 400)
	call("POST", "/auth/challenge", "{}{}", 400)
	call("POST", "/auth/login", "{}", 401)
	key, err := crypto.GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	address := crypto.PubkeyToAddress(key.PublicKey).Hex()
	challenge := call("POST", "/auth/challenge", fmt.Sprintf(`{"address":"%s"}`, address), 200)
	message := challenge["message"].(string)
	hash := crypto.Keccak256([]byte(fmt.Sprintf("\x19Ethereum Signed Message:\n%d%s", len(message), message)))
	sig, err := crypto.Sign(hash, key)
	if err != nil {
		t.Fatal(err)
	}
	sig[64] += 27
	login := fmt.Sprintf(`{"nonce":"%s","signature":"%s"}`, challenge["nonce"], hexutil.Encode(sig))
	token = call("POST", "/auth/login", login, 200)["token"].(string)
	call("POST", "/auth/login", login, 401)
	call("PUT", "/me", `{"name":" "}`, 400)
	call("PUT", "/me", `{"name":"Alex"}`, 200)
	if call("GET", "/me", "", 200)["name"] != "Alex" {
		t.Fatal("name not saved")
	}
	call("GET", "/deals/1", "", 404)
	call("GET", "/deals/1/messages", "", 404)
	call("GET", "/deals/no/messages", "", 400)
	changes := []domain.Change{
		{ID: 1, Buyer: address, Amount: "200", Event: domain.Event{Status: "Created", Actor: "Alice"}},
		{ID: 2, Buyer: "Bob", Amount: "100", Position: 1, Event: domain.Event{Status: "Created", Actor: "Alice"}},
	}
	if err = db.Apply(ctx, 0, 1, "hash", changes); err != nil {
		t.Fatal(err)
	}
	call("GET", "/deals?account="+address, "", 200)
	call("GET", "/deals/1", "", 200)
	call("GET", "/me/summary", "", 200)
	call("GET", "/deals/2/messages", "", 403)
	call("GET", "/deals/1/messages?after=-1", "", 400)
	call("POST", "/deals/1/messages", "{}", 400)
	call("POST", "/deals/1/messages", `{"body":"OK"}`, 201)
	call("GET", "/deals/1/messages", "", 200)
	ready = false
	call("GET", "/health", "", 503)
	call("GET", "/me/summary", "", 503)
	call("GET", "/deals/1/messages", "", 503)
	call("POST", "/auth/logout", "", 204)
	call("GET", "/me", "", 401)
}
