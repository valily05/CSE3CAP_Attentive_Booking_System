package store_test

import (
	"errors"
	"sync"
	"testing"

	"careconnect/internal/store"
)

func TestConcurrentWalkInAddCreatesOneClient(t *testing.T) {
	w := seed(t, 0)
	var wg sync.WaitGroup
	results := make(chan error, 6)
	for range 6 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := w.s.CreateWalkInClient(ctx, store.NewClient{Name: "Duplicate test", Email: "same@example.test", Phone: "081234567890"})
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	created, duplicates := 0, 0
	for err := range results {
		switch {
		case err == nil:
			created++
		case errors.Is(err, store.ErrClientExists):
			duplicates++
		default:
			t.Fatal(err)
		}
	}
	if created != 1 || duplicates != 5 {
		t.Fatalf("created=%d duplicates=%d", created, duplicates)
	}
}
