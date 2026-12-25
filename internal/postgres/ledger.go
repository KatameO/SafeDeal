package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"safedeal/internal/domain"
)

func (s *Store) Cursor(ctx context.Context) (n uint64, hash string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT next_block,last_hash FROM checkpoints WHERE network=$1", s.network).Scan(&n, &hash)
	return
}

// Advance the checkpoint and apply its whole batch in the same transaction.
func (s *Store) Apply(ctx context.Context, from, next uint64, hash string, changes []domain.Change) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(ctx, "UPDATE checkpoints SET next_block=$1,last_hash=$2 WHERE network=$3 AND next_block=$4", next, hash, s.network, from)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return fmt.Errorf("checkpoint changed")
	}
	for _, c := range changes {
		e := c.Event
		if e.Status == "Created" {
			_, err = tx.ExecContext(ctx, "INSERT INTO deals(network,id,seller,buyer,title,amount,status) VALUES($1,$2,$3,$4,$5,$6,$7)", s.network, c.ID, e.Actor, c.Buyer, c.Title, c.Amount, e.Status)
		} else {
			_, err = tx.ExecContext(ctx, "UPDATE deals SET status=$1 WHERE network=$2 AND id=$3", e.Status, s.network, c.ID)
		}
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO events(network,deal,block,position,tx,actor,status) VALUES($1,$2,$3,$4,$5,$6,$7)", s.network, c.ID, e.Block, c.Position, e.Transaction, e.Actor, e.Status)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) Deals(ctx context.Context, id uint64, account string) ([]domain.Deal, error) {
	rows, err := s.db.QueryContext(ctx, `
 SELECT d.id,d.seller,d.buyer,d.title,d.amount::text,d.status,
 json_agg(json_build_object('actor',e.actor,'status',e.status,'transaction',e.tx,'block',e.block)
 ORDER BY e.block,e.position)
 FROM deals d JOIN events e ON d.network=e.network AND d.id=e.deal
 WHERE d.network=$1 AND ($2::bigint=0 OR d.id=$2) AND ($3::text='' OR d.seller=$3 OR d.buyer=$3)
 GROUP BY d.network,d.id ORDER BY d.id`, s.network, id, account)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []domain.Deal{}
	for rows.Next() {
		var d domain.Deal
		var events []byte
		if err = rows.Scan(&d.ID, &d.Seller, &d.Buyer, &d.Title, &d.Amount, &d.Status, &events); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(events, &d.History); err != nil {
			return nil, err
		}
		list = append(list, d)
	}
	return list, rows.Err()
}
