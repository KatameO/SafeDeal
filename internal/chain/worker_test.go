package chain

import (
	"context"
	"encoding/json"
	"github.com/ethereum/go-ethereum/common"
	"math/big"
	"net/http"
	"net/http/httptest"
	"safedeal/internal/domain"
	"testing"
)

type memory struct {
	next uint64
	hash string
}

func (m *memory) Cursor(context.Context) (uint64, string, error) { return m.next, m.hash, nil }
func (m *memory) Apply(_ context.Context, from, next uint64, hash string, _ []domain.Change) error {
	m.next, m.hash = next, hash
	return nil
}
func TestSync(t *testing.T) {
	var cursor memory
	ranges := make(chan string, 5)
	rpc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Method string
			Params []json.RawMessage
		}
		if err := json.NewDecoder(r.Body).Decode(&q); err != nil {
			t.Error(err)
			return
		}
		var result any
		switch q.Method {
		case "eth_blockNumber":
			result = "0x1f5"
		case "eth_getBlockByNumber":
			result = map[string]string{"hash": "ok"}
		case "eth_getLogs":
			var f map[string]string
			if err := json.Unmarshal(q.Params[0], &f); err != nil {
				t.Error(err)
			}
			ranges <- f["fromBlock"] + "-" + f["toBlock"]
			result = []int{}
		}
		json.NewEncoder(w).Encode(map[string]any{"result": result})
	}))
	defer rpc.Close()
	w := Worker{ledger: &cursor, url: rpc.URL}
	for _, expected := range []bool{false, true, true} {
		done, err := w.sync(context.Background())
		if err != nil || done != expected {
			t.Fatal(done, err)
		}
	}
	if len(ranges) != 2 || <-ranges != "0x0-0x1f3" || <-ranges != "0x1f4-0x1f5" {
		t.Fatal("incorrect ranges")
	}
	cursor.hash = "different"
	if _, err := w.sync(context.Background()); err == nil {
		t.Fatal("replaced history accepted")
	}
}
func TestMalformedLog(t *testing.T) {
	if _, err := new(Worker).decode([]chainLog{{}}); err == nil {
		t.Fatal("missing topic accepted")
	}
}

func TestDecodeContractEvents(t *testing.T) {
	t.Chdir("../..")
	w, err := New(&memory{}, "", "")
	if err != nil {
		t.Fatal(err)
	}
	addr := common.HexToAddress("0x01")
	opened, changed := w.abi.Events["Opened"], w.abi.Events["Changed"]
	first, err := opened.Inputs.Pack(uint64(1), addr, addr, big.NewInt(500), "Title")
	if err != nil {
		t.Fatal(err)
	}
	second, err := changed.Inputs.Pack(uint64(1), addr, uint8(1))
	if err != nil {
		t.Fatal(err)
	}
	changes, err := w.decode([]chainLog{
		{Topics: []common.Hash{opened.ID}, Data: first},
		{Topics: []common.Hash{changed.ID}, Data: second},
	})
	if err != nil || len(changes) != 2 || changes[0].Amount != "500" || changes[1].Event.Status != "Funded" {
		t.Fatal(changes, err)
	}
}
