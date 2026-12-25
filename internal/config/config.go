package config

import (
	"errors"
	"github.com/ethereum/go-ethereum/common"
	"os"
)

type Config struct{ Database, Contract, Arbiter, Network, RPC string }

func Load() (Config, error) {
	c := Config{Database: os.Getenv("DATABASE_URL"), Contract: os.Getenv("CONTRACT_ADDRESS"), Arbiter: os.Getenv("ARBITER"), Network: os.Getenv("NETWORK_ID"), RPC: os.Getenv("RPC_URL")}
	if c.Database == "" {
		c.Database = "postgres://safedeal:local_demo@127.0.0.1:55432/safedeal?sslmode=disable"
	}
	if c.RPC == "" {
		c.RPC = "http://127.0.0.1:8545"
	}
	if !common.IsHexAddress(c.Contract) || !common.IsHexAddress(c.Arbiter) || c.Network == "" {
		return c, errors.New("missing or invalid CONTRACT_ADDRESS, ARBITER or NETWORK_ID")
	}
	c.Arbiter = common.HexToAddress(c.Arbiter).Hex()
	return c, nil
}
