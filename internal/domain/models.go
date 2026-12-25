package domain

type Event struct {
	Status      string `json:"status"`
	Actor       string `json:"actor"`
	Transaction string `json:"transaction"`
	Block       uint64 `json:"block"`
}
type Deal struct {
	ID      uint64  `json:"id"`
	Title   string  `json:"title"`
	Seller  string  `json:"seller"`
	Buyer   string  `json:"buyer"`
	Amount  string  `json:"amountWei"`
	Status  string  `json:"status"`
	History []Event `json:"history"`
}
type Message struct {
	ID     int64  `json:"id"`
	Author string `json:"author"`
	Name   string `json:"name"`
	Body   string `json:"body"`
	Sent   int64  `json:"sent"`
}

type Change struct {
	ID, Position         uint64
	Title, Buyer, Amount string
	Event                Event
}
