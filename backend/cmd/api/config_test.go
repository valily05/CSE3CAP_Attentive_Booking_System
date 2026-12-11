package main

import "testing"

func TestListenAddress(t *testing.T) {
	for _, tc := range []struct {
		name, addr, port, want string
		invalid                bool
	}{
		{name: "local default", want: ":8080"},
		{name: "Railway port", port: "9123", want: ":9123"},
		{name: "explicit compose address wins", addr: ":8080", port: "9123", want: ":8080"},
		{name: "invalid port", port: "abc", invalid: true},
		{name: "out of range", port: "65536", invalid: true},
		{name: "malformed explicit address", addr: "localhost", invalid: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := listenAddress(func(key string) string {
				if key == "HTTP_ADDR" {
					return tc.addr
				}
				return tc.port
			})
			if (err != nil) != tc.invalid || got != tc.want {
				t.Fatalf("got %q, %v; want %q invalid=%v", got, err, tc.want, tc.invalid)
			}
		})
	}
}
