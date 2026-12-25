package service

import (
	"safedeal/internal/domain"
	"testing"
)

func TestSummary(t *testing.T) {
	deals := []domain.Deal{
		{Buyer: "A", Status: "Funded", Amount: "100000000000000000000"},
		{Seller: "A", Status: "Disputed", Amount: "3"},
		{Seller: "A", Status: "Completed", Amount: "9"},
		{Buyer: "A", Status: "Completed", Amount: "1"},
		{Buyer: "A", Status: "Refunded", Amount: "5"},
		{Buyer: "B", Status: "Funded", Amount: "10"},
	}
	got := Summarize(deals, "A")
	if got.Total != 5 || got.Locked != "100000000000000000003" || got.Received != "9" || got.Refunded != "5" || got.ByStatus["Completed"] != 2 {
		t.Fatal(got)
	}
}

func TestInvalidSignature(t *testing.T) {
	if SignedBy("0x0", "nonce", "0x01") {
		t.Fatal("invalid signature accepted")
	}
}

func TestChat(t *testing.T) {
	for _, state := range []string{"Funded", "Disputed", "Completed", "Refunded"} {
		d := domain.Deal{Buyer: "buyer", Seller: "seller", Status: state}
		for who, want := range map[string]bool{"buyer": true, "seller": true, "other": false, "judge": state == "Disputed"} {
			if CanChat(d, who, "judge") != want {
				t.Errorf("%s %s", state, who)
			}
		}
	}
}
