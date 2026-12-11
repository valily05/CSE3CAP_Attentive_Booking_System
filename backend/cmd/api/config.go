package main

import (
	"fmt"
	"net"
	"strconv"
	"strings"
)

// listenAddress preserves explicit local configuration and accepts Railway PORT.
func listenAddress(getenv func(string) string) (string, error) {
	addr := strings.TrimSpace(getenv("HTTP_ADDR"))
	if addr == "" {
		port := strings.TrimSpace(getenv("PORT"))
		if port == "" {
			port = "8080"
		}
		addr = ":" + port
	}
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "", fmt.Errorf("HTTP_ADDR must be host:port: %w", err)
	}
	n, err := strconv.Atoi(port)
	if err != nil || n < 1 || n > 65535 {
		return "", fmt.Errorf("HTTP listening port must be between 1 and 65535")
	}
	return addr, nil
}
