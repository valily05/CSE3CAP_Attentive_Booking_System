package store_test

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"careconnect/internal/store/storetest"
)

func TestStagingPostgresRequirements(t *testing.T) {
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, storetest.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	for _, name := range []string{"btree_gist", "pgcrypto"} {
		var exists bool
		if err := conn.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname=$1)", name).Scan(&exists); err != nil || !exists {
			t.Fatalf("extension %s: exists=%v err=%v", name, exists, err)
		}
	}
	var exists bool
	if err := conn.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='booking_no_overlap' AND contype='x')").Scan(&exists); err != nil || !exists {
		t.Fatalf("booking exclusion constraint: exists=%v err=%v", exists, err)
	}
}
