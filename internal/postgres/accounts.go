package postgres

import (
	"context"
	"database/sql"
	"safedeal/internal/domain"
)

func (s *Store) Challenge(ctx context.Context, nonce, address string, expires int64) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO challenges(nonce,address,expires) VALUES($1,$2,$3)", nonce, address, expires)
	return err
}
func (s *Store) Consume(ctx context.Context, nonce string) (address string, err error) {
	err = s.db.QueryRowContext(ctx, "DELETE FROM challenges WHERE nonce=$1 AND expires>extract(epoch FROM now()) RETURNING address", nonce).Scan(&address)
	return
}
func (s *Store) Cleanup(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM challenges WHERE expires<=extract(epoch FROM now()); DELETE FROM sessions WHERE expires<=extract(epoch FROM now())")
	return err
}
func (s *Store) SaveSession(ctx context.Context, digest []byte, address string, expires int64) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO sessions(digest,address,expires) VALUES($1,$2,$3)", digest, address, expires)
	return err
}
func (s *Store) Session(ctx context.Context, digest []byte) (address string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT address FROM sessions WHERE digest=$1 AND expires>extract(epoch FROM now())", digest).Scan(&address)
	return
}
func (s *Store) Logout(ctx context.Context, digest []byte) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM sessions WHERE digest=$1", digest)
	return err
}
func (s *Store) Rename(ctx context.Context, address, name string) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO profiles(address,name) VALUES($1,$2) ON CONFLICT(address) DO UPDATE SET name=excluded.name, updated=now()", address, name)
	return err
}
func (s *Store) Name(ctx context.Context, address string) (name string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT name FROM profiles WHERE address=$1", address).Scan(&name)
	if err == sql.ErrNoRows {
		err = nil
	}
	return
}
func (s *Store) Post(ctx context.Context, id uint64, address, body string, arbiter bool) (key int64, err error) {
	err = s.db.QueryRowContext(ctx, `INSERT INTO messages(network,deal,author,body)
 SELECT network,id,$3,$4 FROM deals WHERE network=$1 AND id=$2
 AND (NOT $5::boolean OR status='Disputed') FOR SHARE RETURNING id`, s.network, id, address, body, arbiter).Scan(&key)
	return
}
func (s *Store) Messages(ctx context.Context, id uint64, after int64) ([]domain.Message, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT m.id,m.author,coalesce(p.name,''),m.body,m.sent
 FROM messages m LEFT JOIN profiles p ON p.address=m.author
 WHERE network=$1 AND deal=$2 AND m.id>$3 ORDER BY m.id LIMIT 50`, s.network, id, after)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []domain.Message{}
	for rows.Next() {
		var m domain.Message
		if err = rows.Scan(&m.ID, &m.Author, &m.Name, &m.Body, &m.Sent); err != nil {
			return nil, err
		}
		list = append(list, m)
	}
	return list, rows.Err()
}
