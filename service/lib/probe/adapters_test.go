package probe

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestKomariAdapterAndAutoDetect(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/nodes", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "success",
			"data": []map[string]any{
				{
					"uuid":       "node-1",
					"name":       "Tokyo-Komari",
					"cpu_name":   "AMD EPYC",
					"arch":       "x86_64",
					"cpu_cores":  4,
					"os":         "Ubuntu 24.04",
					"region":     "jp",
					"mem_total":  8589934592,
					"disk_total": 107374182400,
					"group":      "APAC",
					"tags":       "prod;nvme",
				},
			},
		})
	})
	mux.HandleFunc("/api/rpc2", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"result": map[string]any{
				"node-1": map[string]any{
					"online":         true,
					"cpu":            28.4,
					"ram":            2147483648,
					"ram_total":      8589934592,
					"disk":           21474836480,
					"disk_total":     107374182400,
					"net_in":         1048576,
					"net_out":        524288,
					"load":           0.45,
					"uptime":         86400,
				},
			},
		})
	})

	srv := httptest.NewServer(mux)
	defer srv.Close()

	res := Fetch(FetchConfig{
		SourceId:   1,
		SourceName: "Komari Test",
		Provider:   "auto",
		BaseUrl:    srv.URL,
	})
	if res.Error != "" {
		t.Fatalf("expected no error, got: %s", res.Error)
	}
	if res.DetectedProvider != "komari" {
		t.Fatalf("expected detected provider komari, got %s", res.DetectedProvider)
	}
	if len(res.Nodes) != 1 {
		t.Fatalf("expected 1 node, got %d", len(res.Nodes))
	}
	n := res.Nodes[0]
	if !n.Online || n.Region != "JP" || n.CPUUsage != 28.4 || n.MemPercent != 25.0 || n.DiskPercent != 20.0 {
		t.Fatalf("unexpected node metrics: %+v", n)
	}
}

func TestServerStatusAdapter(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/json/stats.json", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"updated": 1730000000,
			"servers": []map[string]any{
				{
					"name":         "hk-01",
					"alias":        "Hong Kong Pro",
					"location":     "HK",
					"type":         "kvm",
					"online4":      true,
					"cpu":          33.5,
					"memory_total": 4194304, // 4 GiB in KiB
					"memory_used":  2097152, // 2 GiB in KiB
					"hdd_total":    102400,  // 100 GiB in MiB
					"hdd_used":     51200,   // 50 GiB in MiB
					"network_rx":   204800,
					"network_tx":   102400,
					"load_1":       0.62,
				},
			},
		})
	})

	srv := httptest.NewServer(mux)
	defer srv.Close()

	res := Fetch(FetchConfig{
		SourceId:   2,
		SourceName: "SS Test",
		Provider:   "auto",
		BaseUrl:    srv.URL,
	})
	if res.Error != "" {
		t.Fatalf("expected no error, got %s", res.Error)
	}
	if res.DetectedProvider != "serverstatus" {
		t.Fatalf("expected serverstatus, got %s", res.DetectedProvider)
	}
	if len(res.Nodes) != 1 {
		t.Fatalf("expected 1 node, got %d", len(res.Nodes))
	}
	n := res.Nodes[0]
	if !n.Online || n.Name != "Hong Kong Pro" || n.MemPercent != 50.0 || n.DiskPercent != 50.0 {
		t.Fatalf("unexpected serverstatus node: %+v", n)
	}
}
