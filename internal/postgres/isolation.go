package postgres

import (
	"context"
	"crypto/rand"
	"database/sql"
	"log/slog"
	"net/url"
	"strings"
)

// IsolatedURL allocates a fresh PostgreSQL namespace for one integration run.
func IsolatedURL(ctx context.Context, dsn string) (string, func(), error) {
	u, err := url.Parse(dsn)
	if err != nil {
		return "", nil, err
	}
	admin, err := sql.Open("postgres", dsn)
	if err != nil {
		return "", nil, err
	}
	name := "test_" + strings.ToLower(rand.Text())
	if _, err = admin.ExecContext(ctx, "CREATE SCHEMA "+name); err != nil {
		admin.Close()
		return "", nil, err
	}
	params := u.Query()
	params.Set("search_path", name)
	u.RawQuery = params.Encode()
	return u.String(), func() {
		defer admin.Close()
		if _, err := admin.Exec("DROP SCHEMA " + name + " CASCADE"); err != nil {
			slog.Warn("test cleanup", "error", err)
		}
	}, nil
}
