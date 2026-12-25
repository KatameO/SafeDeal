package config

import "testing"

func TestLoad(t *testing.T) {
	t.Setenv("NETWORK_ID", "")
	if _, err := Load(); err == nil {
		t.Fatal("missing network accepted")
	}
	t.Setenv("NETWORK_ID", "test")
	t.Setenv("ARBITER", "0x1234567890123456789012345678901234567890")
	t.Setenv("CONTRACT_ADDRESS", "0x2234567890123456789012345678901234567890")
	t.Setenv("DATABASE_URL", "custom")
	t.Setenv("RPC_URL", "http://localhost:9000")
	c, err := Load()
	if err != nil || c.Database != "custom" || c.RPC != "http://localhost:9000" {
		t.Fatal(c, err)
	}
}
