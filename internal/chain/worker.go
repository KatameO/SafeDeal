package chain

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"log/slog"
	"math/big"
	"net/http"
	"os"
	"safedeal/internal/domain"
	"strings"
	"sync/atomic"
	"time"
)

type Ledger interface {
	Cursor(context.Context) (uint64, string, error)
	Apply(context.Context, uint64, uint64, string, []domain.Change) error
}
type Worker struct {
	ledger       Ledger
	abi          abi.ABI
	url, address string
	ready        atomic.Bool
}

func New(ledger Ledger, url, address string) (*Worker, error) {
	data, err := os.ReadFile("artifacts/contracts/SafeDeal.sol/SafeDeal.json")
	if err != nil {
		return nil, err
	}
	var a struct{ ABI abi.ABI }
	if err = json.Unmarshal(data, &a); err != nil {
		return nil, err
	}
	return &Worker{ledger: ledger, url: url, address: address, abi: a.ABI}, nil
}

type chainLog struct {
	Topics                []common.Hash
	Data                  hexutil.Bytes
	TransactionHash       string
	BlockNumber, LogIndex hexutil.Uint64
}

func (w *Worker) decode(entries []chainLog) ([]domain.Change, error) {
	changes := make([]domain.Change, 0, len(entries))
	for _, l := range entries {
		if len(l.Topics) == 0 {
			return nil, fmt.Errorf("missing event signature")
		}
		event, err := w.abi.EventByID(l.Topics[0])
		if err != nil {
			return nil, err
		}
		v, err := event.Inputs.Unpack(l.Data)
		if err != nil {
			return nil, err
		}
		c := domain.Change{ID: v[0].(uint64), Position: uint64(l.LogIndex), Event: domain.Event{
			Actor: v[1].(common.Address).Hex(), Transaction: l.TransactionHash, Block: uint64(l.BlockNumber)}}
		switch event.Name {
		case "Opened":
			c.Event.Status = "Created"
			c.Buyer = v[2].(common.Address).Hex()
			c.Amount = v[3].(*big.Int).String()
			// PostgreSQL text cannot contain NUL or malformed UTF-8.
			c.Title = strings.ReplaceAll(strings.ToValidUTF8(v[4].(string), "�"), "\x00", "�")
		case "Changed":
			statuses := [...]string{"Created", "Funded", "Shipped", "Completed", "Disputed", "Refunded", "Cancelled"}
			status := int(v[2].(uint8))
			if status == 0 || status >= len(statuses) {
				return nil, fmt.Errorf("invalid status")
			}
			c.Event.Status = statuses[status]
		default:
			return nil, fmt.Errorf("unexpected event")
		}
		changes = append(changes, c)
	}
	return changes, nil
}

func (w *Worker) rpc(ctx context.Context, method string, params []any, out any) error {
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", w.url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var reply struct{ Result json.RawMessage }
	if err = json.NewDecoder(res.Body).Decode(&reply); err != nil {
		return err
	}
	if res.StatusCode != 200 || len(reply.Result) == 0 || string(reply.Result) == "null" {
		return fmt.Errorf("RPC %s failed", method)
	}
	return json.Unmarshal(reply.Result, out)
}
func (w *Worker) hash(ctx context.Context, n uint64) (string, error) {
	var block struct{ Hash string }
	err := w.rpc(ctx, "eth_getBlockByNumber", []any{hexutil.EncodeUint64(n), false}, &block)
	if err == nil && block.Hash == "" {
		err = fmt.Errorf("empty block hash")
	}
	return block.Hash, err
}

func (w *Worker) sync(ctx context.Context) (bool, error) {
	from, previous, err := w.ledger.Cursor(ctx)
	if err != nil {
		return false, err
	}
	var tip hexutil.Uint64
	if err = w.rpc(ctx, "eth_blockNumber", []any{}, &tip); err != nil {
		return false, err
	}
	if from > 0 {
		hash, err := w.hash(ctx, from-1)
		if err != nil {
			return false, err
		}
		if hash != previous {
			return false, fmt.Errorf("chain changed at block %d", from-1)
		}
	}
	if from > uint64(tip) {
		return true, nil
	}
	end := min(from+499, uint64(tip))
	filter := map[string]string{"address": w.address, "fromBlock": hexutil.EncodeUint64(from), "toBlock": hexutil.EncodeUint64(end)}
	hash, err := w.hash(ctx, end)
	if err != nil {
		return false, err
	}
	var logs []chainLog
	if err = w.rpc(ctx, "eth_getLogs", []any{filter}, &logs); err != nil {
		return false, err
	}
	changes, err := w.decode(logs)
	if err != nil {
		return false, err
	}
	check, err := w.hash(ctx, end)
	if err != nil {
		return false, err
	}
	if check != hash {
		return false, fmt.Errorf("chain changed during sync")
	}
	return end == uint64(tip), w.ledger.Apply(ctx, from, end+1, hash, changes)
}
func (w *Worker) Ready() bool { return w.ready.Load() }
func (w *Worker) Run(ctx context.Context) {
	ticker := time.NewTicker(400 * time.Millisecond)
	defer ticker.Stop()
	for {
		batch, cancel := context.WithTimeout(ctx, 5*time.Second)
		done, err := w.sync(batch)
		cancel()
		w.ready.Store(err == nil && done)
		if err != nil && ctx.Err() == nil {
			slog.Warn("sync failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// Disputed checks live state for the arbiter between background sync cycles.
func (w *Worker) Disputed(ctx context.Context, id uint64) (bool, error) {
	data, err := w.abi.Pack("deals", id)
	if err != nil {
		return false, err
	}
	var raw hexutil.Bytes
	call := map[string]string{"to": w.address, "data": hexutil.Encode(data)}
	if err = w.rpc(ctx, "eth_call", []any{call, "latest"}, &raw); err != nil {
		return false, err
	}
	fields, err := w.abi.Unpack("deals", raw)
	if err != nil {
		return false, err
	}
	return fields[3].(uint8) == 4, nil
}
