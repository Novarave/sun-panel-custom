package serviceCheck

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHTTPAndSSLCheck(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()

	res := Execute(CheckRequest{
		CheckType:          "http",
		Target:             srv.URL,
		ExpectedStatus:     "200",
		TimeoutSec:         3,
		CheckSSL:           true,
		InsecureSkipVerify: true,
	})

	if res.Status != "up" && res.Status != "degraded" {
		t.Fatalf("expected up/degraded, got %+v", res)
	}
	if res.StatusCode != 200 {
		t.Fatalf("expected status 200, got %d", res.StatusCode)
	}
	if res.SSLExpiresAt == "" {
		t.Fatalf("expected SSL certificate expiry to be parsed, got %+v", res)
	}
}

func TestTCPPortCheck(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("failed to listen: %v", err)
	}
	defer ln.Close()

	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			_ = conn.Close()
		}
	}()

	res := Execute(CheckRequest{
		CheckType:  "tcp",
		Target:     ln.Addr().String(),
		TimeoutSec: 3,
		CheckSSL:   false,
	})
	if res.Status != "up" {
		t.Fatalf("expected TCP port up, got %+v", res)
	}
}
