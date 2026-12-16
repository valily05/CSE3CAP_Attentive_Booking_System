package store

import (
	"strings"
	"testing"
	"unicode/utf8"
)

func TestKnowledgeChunksPreserveUTF8AndOverlap(t *testing.T) {
	text := strings.Repeat("Prosedur penjadwalan ulang — persetujuan administrator. ", 100)
	chunks := knowledgeChunks(text)
	if len(chunks) < 2 {
		t.Fatal("expected several chunks")
	}
	for i, c := range chunks {
		if !utf8.ValidString(c) || len([]rune(c)) > 1400 {
			t.Fatal("invalid chunk")
		}
		if i > 0 {
			previous := []rune(chunks[i-1])
			if !strings.HasPrefix(c, string(previous[len(previous)-160:])) {
				t.Fatal("missing overlap")
			}
		}
	}
}
