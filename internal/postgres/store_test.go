package postgres

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"safedeal/internal/domain"
	"testing"
	"time"
)

func TestLedger(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	url, cleanup, err := IsolatedURL(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer cleanup()
	open := func(network string) *Store {
		db, err := Open(ctx, url, network)
		if err != nil {
			t.Fatal(err)
		}
		return db
	}
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	s := open("first")
	defer s.Close()
	c := domain.Change{ID: 1, Buyer: "buyer", Title: "Test", Amount: "1234567890123456789012345", Event: domain.Event{Actor: "seller", Block: 2, Status: "Created", Transaction: "hash"}}
	if s.Apply(ctx, 0, 3, "a", []domain.Change{c, c}) == nil {
		t.Fatal("duplicate accepted")
	}
	next, _, err := s.Cursor(ctx)
	check(err)
	rows, err := s.Deals(ctx, 0, "")
	check(err)
	if next != 0 || len(rows) != 0 {
		t.Fatal("partial transaction")
	}
	check(s.Apply(ctx, 0, 3, "a", []domain.Change{c}))
	if s.Apply(ctx, 0, 3, "a", nil) == nil {
		t.Fatal("stale worker advanced cursor")
	}
	check(s.Rename(ctx, "seller", "Кирилл"))
	_, err = s.Post(ctx, 1, "seller", "OK", false)
	check(err)
	check(s.Close())
	restored := open("first")
	defer restored.Close()
	next, hash, err := restored.Cursor(ctx)
	check(err)
	if next != 3 || hash != "a" {
		t.Fatal(next, hash)
	}
	check(restored.Apply(ctx, 3, 4, "b", []domain.Change{{ID: 1, Event: domain.Event{Block: 3, Status: "Funded", Actor: "buyer"}}}))
	rows, err = restored.Deals(ctx, 1, "buyer")
	check(err)
	if len(rows) != 1 || len(rows[0].History) != 2 || rows[0].Status != "Funded" || rows[0].Amount != c.Amount {
		t.Fatal(rows)
	}
	msgs, err := restored.Messages(ctx, 1, 0)
	check(err)
	if len(msgs) != 1 || msgs[0].Name != "Кирилл" {
		t.Fatal(msgs)
	}
	other := open("second")
	defer other.Close()
	msgs, err = other.Messages(ctx, 1, 0)
	check(err)
	if len(msgs) != 0 {
		t.Fatal("messages crossed networks")
	}
	check(other.Challenge(ctx, "nonce", "a", 1))
	if _, err = other.Consume(ctx, "nonce"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("expired challenge accepted")
	}
	check(other.SaveSession(ctx, []byte("token"), "a", 1))
	if _, err = other.Session(ctx, []byte("token")); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("expired session accepted")
	}
	check(other.Cleanup(ctx))
}
