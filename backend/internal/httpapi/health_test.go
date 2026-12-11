package httpapi_test

import (
	"net/http"
	"testing"

	"careconnect/internal/httpapi/apitest"
)

func TestReadiness(t *testing.T) {
	e := apitest.New(t)
	client := e.Client()
	var response map[string]string
	if got := client.Do("GET", "/api/health", nil, &response); got != http.StatusOK || response["status"] != "ok" {
		t.Fatalf("healthy: %d %v", got, response)
	}
	e.Store.Close()
	if got := client.Do("GET", "/api/health", nil, &response); got != http.StatusServiceUnavailable || response["status"] != "unavailable" {
		t.Fatalf("unavailable: %d %v", got, response)
	}
}
