package service

import (
	"math/big"
	"safedeal/internal/domain"
)

func CanChat(d domain.Deal, address, arbiter string) bool {
	return address == d.Buyer || address == d.Seller || (address == arbiter && d.Status == "Disputed")
}

type Summary struct {
	Total    int            `json:"total"`
	ByStatus map[string]int `json:"byStatus"`
	Locked   string         `json:"lockedWei"`
	Received string         `json:"receivedWei"`
	Refunded string         `json:"refundedWei"`
}

func Summarize(deals []domain.Deal, address string) Summary {
	stats := Summary{ByStatus: map[string]int{}}
	locked, received, refunded := new(big.Int), new(big.Int), new(big.Int)
	for _, d := range deals {
		if d.Seller != address && d.Buyer != address {
			continue
		}
		stats.Total++
		stats.ByStatus[d.Status]++
		amount, _ := new(big.Int).SetString(d.Amount, 10)
		switch d.Status {
		case "Funded", "Shipped", "Disputed":
			locked.Add(locked, amount)
		case "Completed":
			if d.Seller == address {
				received.Add(received, amount)
			}
		case "Refunded":
			if d.Buyer == address {
				refunded.Add(refunded, amount)
			}
		}
	}
	stats.Locked = locked.String()
	stats.Received = received.String()
	stats.Refunded = refunded.String()
	return stats
}
