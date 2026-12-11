package probe

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const defaultHTTPTimeout = 8 * time.Second

func newHTTPClient(insecure bool) *http.Client {
	return &http.Client{
		Timeout: defaultHTTPTimeout,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: insecure},
		},
	}
}

// Fetch 根据 provider 拉取探针节点数据，支持 auto 自动探测
func Fetch(cfg FetchConfig) FetchResult {
	provider := strings.ToLower(strings.TrimSpace(cfg.Provider))
	if provider == "" {
		provider = "auto"
	}

	switch provider {
	case "demo":
		return FetchResult{
			DetectedProvider: "demo",
			Nodes:            generateDemoNodes(cfg),
		}
	case "komari":
		nodes, err := fetchKomari(cfg)
		if err != nil {
			return FetchResult{DetectedProvider: "komari", Error: err.Error()}
		}
		return FetchResult{DetectedProvider: "komari", Nodes: nodes}
	case "serverstatus":
		nodes, err := fetchServerStatus(cfg)
		if err != nil {
			return FetchResult{DetectedProvider: "serverstatus", Error: err.Error()}
		}
		return FetchResult{DetectedProvider: "serverstatus", Nodes: nodes}
	case "nezha_v1":
		nodes, err := fetchNezhaV1(cfg)
		if err != nil {
			return FetchResult{DetectedProvider: "nezha_v1", Error: err.Error()}
		}
		return FetchResult{DetectedProvider: "nezha_v1", Nodes: nodes}
	case "nezha_v0":
		nodes, err := fetchNezhaV0(cfg)
		if err != nil {
			return FetchResult{DetectedProvider: "nezha_v0", Error: err.Error()}
		}
		return FetchResult{DetectedProvider: "nezha_v0", Nodes: nodes}
	case "auto":
		return fetchAuto(cfg)
	default:
		return FetchResult{DetectedProvider: provider, Error: "unsupported probe provider: " + provider}
	}
}

func fetchAuto(cfg FetchConfig) FetchResult {
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseUrl), "/")
	if base == "" {
		return FetchResult{Error: "probe base URL is empty"}
	}

	// 如果直接指向 .json，优先按 ServerStatus 解析
	if strings.HasSuffix(strings.ToLower(base), ".json") {
		if nodes, err := fetchServerStatus(cfg); err == nil {
			return FetchResult{DetectedProvider: "serverstatus", Nodes: nodes}
		}
	}

	attempts := []struct {
		name string
		fn   func(FetchConfig) ([]ProbeNode, error)
	}{
		{"komari", fetchKomari},
		{"serverstatus", fetchServerStatus},
		{"nezha_v0", fetchNezhaV0},
		{"nezha_v1", fetchNezhaV1},
	}

	var errs []string
	for _, attempt := range attempts {
		nodes, err := attempt.fn(cfg)
		if err == nil {
			return FetchResult{
				DetectedProvider: attempt.name,
				Nodes:            nodes,
			}
		}
		errs = append(errs, fmt.Sprintf("%s: %v", attempt.name, err))
	}

	return FetchResult{
		DetectedProvider: "auto",
		Error:            "未能自动识别探针类型 (" + strings.Join(errs, "; ") + ")",
	}
}

// ======================= Komari Adapter =======================

type komariNodesResp struct {
	Status  string             `json:"status"`
	Message string             `json:"message"`
	Data    []komariClientInfo `json:"data"`
}

type komariClientInfo struct {
	UUID           string  `json:"uuid"`
	Name           string  `json:"name"`
	CPUName        string  `json:"cpu_name"`
	Virtualization string  `json:"virtualization"`
	Arch           string  `json:"arch"`
	CPUCores       int     `json:"cpu_cores"`
	OS             string  `json:"os"`
	Region         string  `json:"region"`
	MemTotal       uint64  `json:"mem_total"`
	SwapTotal      uint64  `json:"swap_total"`
	DiskTotal      uint64  `json:"disk_total"`
	Group          string  `json:"group"`
	Tags           string  `json:"tags"`
	Hidden         bool    `json:"hidden"`
	ExpiredAt      *string `json:"expired_at"`
}

type komariRecentResp struct {
	Status string         `json:"status"`
	Data   []komariRecord `json:"data"`
}

type komariRecord struct {
	Client         string  `json:"client"`
	Time           string  `json:"time"`
	CPU            float64 `json:"cpu"`
	RAM            uint64  `json:"ram"`
	RAMTotal       uint64  `json:"ram_total"`
	Swap           uint64  `json:"swap"`
	SwapTotal      uint64  `json:"swap_total"`
	Load           float64 `json:"load"`
	Temp           float64 `json:"temp"`
	Disk           uint64  `json:"disk"`
	DiskTotal      uint64  `json:"disk_total"`
	NetIn          uint64  `json:"net_in"`
	NetOut         uint64  `json:"net_out"`
	NetTotalUp     uint64  `json:"net_total_up"`
	NetTotalDown   uint64  `json:"net_total_down"`
	Process        int     `json:"process"`
	Connections    int     `json:"connections"`
	ConnectionsUDP int     `json:"connections_udp"`
	Uptime         uint64  `json:"uptime"`
}

type komariRPC2Resp struct {
	Result map[string]komariRPC2NodeStatus `json:"result"`
	Error  interface{}                     `json:"error"`
}

type komariRPC2NodeStatus struct {
	Client         string  `json:"client"`
	Time           string  `json:"time"`
	UpdatedAt      string  `json:"updated_at"`
	Online         *bool   `json:"online"`
	CPU            float64 `json:"cpu"`
	RAM            uint64  `json:"ram"`
	RAMTotal       uint64  `json:"ram_total"`
	Swap           uint64  `json:"swap"`
	SwapTotal      uint64  `json:"swap_total"`
	Load           float64 `json:"load"`
	Load5          float64 `json:"load5"`
	Load15         float64 `json:"load15"`
	Temp           float64 `json:"temp"`
	Disk           uint64  `json:"disk"`
	DiskTotal      uint64  `json:"disk_total"`
	NetIn          uint64  `json:"net_in"`
	NetOut         uint64  `json:"net_out"`
	NetTotalUp     uint64  `json:"net_total_up"`
	NetTotalDown   uint64  `json:"net_total_down"`
	Connections    int     `json:"connections"`
	ConnectionsUDP int     `json:"connections_udp"`
	Uptime         uint64  `json:"uptime"`
}

func fetchKomari(cfg FetchConfig) ([]ProbeNode, error) {
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseUrl), "/")
	if base == "" {
		return nil, errors.New("empty base url")
	}

	client := newHTTPClient(cfg.InsecureSkipVerify)
	req, err := http.NewRequest(http.MethodGet, base+"/api/nodes", nil)
	if err != nil {
		return nil, err
	}
	if cfg.ApiToken != "" {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(cfg.ApiToken))
	}

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}

	var nodesResp komariNodesResp
	if err := json.Unmarshal(body, &nodesResp); err != nil {
		return nil, err
	}
	if strings.ToLower(nodesResp.Status) != "success" {
		if nodesResp.Message != "" {
			return nil, errors.New(nodesResp.Message)
		}
		return nil, errors.New("not a valid Komari /api/nodes response")
	}

	// 优先尝试一次 RPC2 获取全部最新状态
	latestMap := fetchKomariRPC2Latest(client, base, cfg.ApiToken)

	// 若 RPC2 不可用或为空，降级为并发拉取 /api/recent/:uuid（上限 8 并发）
	if len(latestMap) == 0 && len(nodesResp.Data) > 0 {
		latestMap = fetchKomariRecentFallback(client, base, cfg.ApiToken, nodesResp.Data)
	}

	nodes := make([]ProbeNode, 0, len(nodesResp.Data))
	for _, c := range nodesResp.Data {
		if c.Hidden && cfg.ApiToken == "" {
			continue
		}
		node := ProbeNode{
			ID:         c.UUID,
			SourceId:   cfg.SourceId,
			SourceName: cfg.SourceName,
			Provider:   "komari",
			Name:       strings.TrimSpace(c.Name),
			Region:     normalizeRegion(c.Region),
			Group:      strings.TrimSpace(c.Group),
			Tags:       splitTags(c.Tags),
			OS:         c.OS,
			Arch:       c.Arch,
			CPUName:    c.CPUName,
			CPUCores:   c.CPUCores,
			MemTotal:   c.MemTotal,
			SwapTotal:  c.SwapTotal,
			DiskTotal:  c.DiskTotal,
		}
		if c.ExpiredAt != nil {
			node.ExpiredAt = *c.ExpiredAt
		}

		if st, ok := latestMap[c.UUID]; ok {
			node.CPUUsage = clampPercent(st.CPU)
			node.MemUsed = st.RAM
			if st.RAMTotal > 0 {
				node.MemTotal = st.RAMTotal
			}
			node.DiskUsed = st.Disk
			if st.DiskTotal > 0 {
				node.DiskTotal = st.DiskTotal
			}
			node.SwapUsed = st.Swap
			if st.SwapTotal > 0 {
				node.SwapTotal = st.SwapTotal
			}
			node.NetInSpeed = st.NetIn
			node.NetOutSpeed = st.NetOut
			node.NetTotalIn = st.NetTotalDown
			node.NetTotalOut = st.NetTotalUp
			node.Load1 = round2(st.Load)
			node.Load5 = round2(st.Load5)
			node.Load15 = round2(st.Load15)
			node.Temp = round1(st.Temp)
			node.TCPConns = st.Connections
			node.UDPConns = st.ConnectionsUDP
			node.Uptime = st.Uptime

			ts := st.Time
			if ts == "" {
				ts = st.UpdatedAt
			}
			node.LastUpdated = ts

			if st.Online != nil {
				node.Online = *st.Online
			} else {
				node.Online = isRecentTimestamp(ts, 120*time.Second)
			}
		}

		node.MemPercent = calcPercent(node.MemUsed, node.MemTotal)
		node.DiskPercent = calcPercent(node.DiskUsed, node.DiskTotal)
		nodes = append(nodes, node)
	}

	return nodes, nil
}

func fetchKomariRPC2Latest(client *http.Client, base, token string) map[string]komariRPC2NodeStatus {
	payload := []byte(`{"jsonrpc":"2.0","method":"common:getNodesLatestStatus","params":{},"id":1}`)
	req, err := http.NewRequest(http.MethodPost, base+"/api/rpc2", bytes.NewReader(payload))
	if err != nil {
		return nil
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil
	}
	var rpcResp komariRPC2Resp
	if err := json.Unmarshal(body, &rpcResp); err != nil || rpcResp.Error != nil || len(rpcResp.Result) == 0 {
		return nil
	}
	return rpcResp.Result
}

func fetchKomariRecentFallback(client *http.Client, base, token string, clients []komariClientInfo) map[string]komariRPC2NodeStatus {
	result := make(map[string]komariRPC2NodeStatus)
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 8)

	for _, c := range clients {
		if c.UUID == "" {
			continue
		}
		wg.Add(1)
		go func(uuid string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			req, err := http.NewRequest(http.MethodGet, base+"/api/recent/"+uuid, nil)
			if err != nil {
				return
			}
			if token != "" {
				req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
			if err != nil {
				return
			}
			var recent komariRecentResp
			if err := json.Unmarshal(body, &recent); err != nil || len(recent.Data) == 0 {
				return
			}
			last := recent.Data[len(recent.Data)-1]
			mu.Lock()
			result[uuid] = komariRPC2NodeStatus{
				Client:         uuid,
				Time:           last.Time,
				CPU:            last.CPU,
				RAM:            last.RAM,
				RAMTotal:       last.RAMTotal,
				Swap:           last.Swap,
				SwapTotal:      last.SwapTotal,
				Load:           last.Load,
				Temp:           last.Temp,
				Disk:           last.Disk,
				DiskTotal:      last.DiskTotal,
				NetIn:          last.NetIn,
				NetOut:         last.NetOut,
				NetTotalUp:     last.NetTotalUp,
				NetTotalDown:   last.NetTotalDown,
				Connections:    last.Connections,
				ConnectionsUDP: last.ConnectionsUDP,
				Uptime:         last.Uptime,
			}
			mu.Unlock()
		}(c.UUID)
	}
	wg.Wait()
	return result
}

// ======================= ServerStatus Adapter =======================

type serverStatusResp struct {
	Servers []serverStatusNode `json:"servers"`
	Updated interface{}        `json:"updated"`
}

type serverStatusNode struct {
	Name        string      `json:"name"`
	Alias       string      `json:"alias"`
	Type        string      `json:"type"`
	Host        string      `json:"host"`
	Location    string      `json:"location"`
	Online4     bool        `json:"online4"`
	Online6     bool        `json:"online6"`
	Uptime      interface{} `json:"uptime"`
	Load1       float64     `json:"load_1"`
	Load5       float64     `json:"load_5"`
	Load15      float64     `json:"load_15"`
	Load        float64     `json:"load"`
	NetworkRx   uint64      `json:"network_rx"`
	NetworkTx   uint64      `json:"network_tx"`
	NetworkIn   uint64      `json:"network_in"`
	NetworkOut  uint64      `json:"network_out"`
	CPU         float64     `json:"cpu"`
	MemoryTotal uint64      `json:"memory_total"`
	MemoryUsed  uint64      `json:"memory_used"`
	SwapTotal   uint64      `json:"swap_total"`
	SwapUsed    uint64      `json:"swap_used"`
	HDDTotal    uint64      `json:"hdd_total"`
	HDDUsed     uint64      `json:"hdd_used"`
	TCPCount    int         `json:"tcp_count"`
	UDPCount    int         `json:"udp_count"`
	OS          string      `json:"os"`
	Group       string      `json:"group"`
	Labels      string      `json:"labels"`
}

func fetchServerStatus(cfg FetchConfig) ([]ProbeNode, error) {
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseUrl), "/")
	if base == "" {
		return nil, errors.New("empty base url")
	}

	targetURL := base
	if !strings.HasSuffix(strings.ToLower(base), ".json") {
		targetURL = base + "/json/stats.json"
	}

	client := newHTTPClient(cfg.InsecureSkipVerify)
	req, err := http.NewRequest(http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	if cfg.ApiToken != "" {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(cfg.ApiToken))
	}

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}

	var ssResp serverStatusResp
	if err := json.Unmarshal(body, &ssResp); err != nil {
		return nil, err
	}
	if ssResp.Servers == nil {
		return nil, errors.New("not a valid ServerStatus stats.json response")
	}

	updatedStr := time.Now().Format(time.RFC3339)
	if ssResp.Updated != nil {
		if ts, ok := toInt64(ssResp.Updated); ok && ts > 0 {
			updatedStr = time.Unix(ts, 0).Format(time.RFC3339)
		}
	}

	nodes := make([]ProbeNode, 0, len(ssResp.Servers))
	for i, s := range ssResp.Servers {
		name := s.Alias
		if name == "" {
			name = s.Name
		}
		if name == "" {
			name = s.Host
		}
		// ServerStatus 标准单位：memory 为 KiB，hdd 为 MiB（如极大则视为 bytes）
		memTotal := normalizeSizeFromKiB(s.MemoryTotal)
		memUsed := normalizeSizeFromKiB(s.MemoryUsed)
		swapTotal := normalizeSizeFromKiB(s.SwapTotal)
		swapUsed := normalizeSizeFromKiB(s.SwapUsed)
		diskTotal := normalizeSizeFromMiB(s.HDDTotal)
		diskUsed := normalizeSizeFromMiB(s.HDDUsed)

		load1 := s.Load1
		if load1 == 0 && s.Load > 0 {
			load1 = s.Load
		}

		node := ProbeNode{
			ID:          fmt.Sprintf("ss-%d-%s", i, name),
			SourceId:    cfg.SourceId,
			SourceName:  cfg.SourceName,
			Provider:    "serverstatus",
			Name:        name,
			Region:      normalizeRegion(s.Location),
			Group:       s.Group,
			Tags:        splitTags(s.Labels),
			OS:          firstNonEmpty(s.OS, s.Type),
			Online:      s.Online4 || s.Online6,
			CPUUsage:    clampPercent(s.CPU),
			MemUsed:     memUsed,
			MemTotal:    memTotal,
			MemPercent:  calcPercent(memUsed, memTotal),
			DiskUsed:    diskUsed,
			DiskTotal:   diskTotal,
			DiskPercent: calcPercent(diskUsed, diskTotal),
			SwapUsed:    swapUsed,
			SwapTotal:   swapTotal,
			NetInSpeed:  s.NetworkRx,
			NetOutSpeed: s.NetworkTx,
			NetTotalIn:  s.NetworkIn,
			NetTotalOut: s.NetworkOut,
			Load1:       round2(load1),
			Load5:       round2(s.Load5),
			Load15:      round2(s.Load15),
			Uptime:      parseUptimeSeconds(s.Uptime),
			TCPConns:    s.TCPCount,
			UDPConns:    s.UDPCount,
			LastUpdated: updatedStr,
		}
		nodes = append(nodes, node)
	}

	return nodes, nil
}

// ======================= Nezha v0 & v1 Adapters =======================

type nezhaV0Resp struct {
	Code   int               `json:"code"`
	Result []nezhaServerItem `json:"result"`
}

type nezhaV1Resp struct {
	Success bool              `json:"success"`
	Data    []nezhaServerItem `json:"data"`
}

type nezhaServerItem struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Tag        string `json:"tag"`
	LastActive any    `json:"last_active"`
	Host       struct {
		Platform    string   `json:"platform"`
		CPU         []string `json:"cpu"`
		MemTotal    uint64   `json:"mem_total"`
		DiskTotal   uint64   `json:"disk_total"`
		SwapTotal   uint64   `json:"swap_total"`
		Arch        string   `json:"arch"`
		CountryCode string   `json:"country_code"`
	} `json:"host"`
	Status struct {
		CPU            float64 `json:"cpu"`
		MemUsed        uint64  `json:"mem_used"`
		SwapUsed       uint64  `json:"swap_used"`
		DiskUsed       uint64  `json:"disk_used"`
		NetInTransfer  uint64  `json:"net_in_transfer"`
		NetOutTransfer uint64  `json:"net_out_transfer"`
		NetInSpeed     uint64  `json:"net_in_speed"`
		NetOutSpeed    uint64  `json:"net_out_speed"`
		Uptime         uint64  `json:"uptime"`
		Load1          float64 `json:"load_1"`
		Load5          float64 `json:"load_5"`
		Load15         float64 `json:"load_15"`
		TCPConnCount   int     `json:"tcp_conn_count"`
		UDPConnCount   int     `json:"udp_conn_count"`
	} `json:"status"`
	State *struct {
		CPU            float64 `json:"cpu"`
		MemUsed        uint64  `json:"mem_used"`
		SwapUsed       uint64  `json:"swap_used"`
		DiskUsed       uint64  `json:"disk_used"`
		NetInTransfer  uint64  `json:"net_in_transfer"`
		NetOutTransfer uint64  `json:"net_out_transfer"`
		NetInSpeed     uint64  `json:"net_in_speed"`
		NetOutSpeed    uint64  `json:"net_out_speed"`
		Uptime         uint64  `json:"uptime"`
		Load1          float64 `json:"load_1"`
		Load5          float64 `json:"load_5"`
		Load15         float64 `json:"load_15"`
		TCPConnCount   int     `json:"tcp_conn_count"`
		UDPConnCount   int     `json:"udp_conn_count"`
	} `json:"state"`
	GeoIP *struct {
		CountryCode string `json:"country_code"`
	} `json:"geoip"`
}

func fetchNezhaV0(cfg FetchConfig) ([]ProbeNode, error) {
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseUrl), "/")
	if base == "" {
		return nil, errors.New("empty base url")
	}
	client := newHTTPClient(cfg.InsecureSkipVerify)
	req, err := http.NewRequest(http.MethodGet, base+"/api/v1/server/details", nil)
	if err != nil {
		return nil, err
	}
	if cfg.ApiToken != "" {
		req.Header.Set("Authorization", strings.TrimSpace(cfg.ApiToken))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	var nz nezhaV0Resp
	if err := json.Unmarshal(body, &nz); err != nil {
		return nil, err
	}
	if nz.Code != 0 || nz.Result == nil {
		return nil, errors.New("not a valid Nezha v0 response")
	}
	return convertNezhaItems(cfg, "nezha_v0", nz.Result), nil
}

func fetchNezhaV1(cfg FetchConfig) ([]ProbeNode, error) {
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseUrl), "/")
	if base == "" {
		return nil, errors.New("empty base url")
	}
	client := newHTTPClient(cfg.InsecureSkipVerify)
	req, err := http.NewRequest(http.MethodGet, base+"/api/v1/server", nil)
	if err != nil {
		return nil, err
	}
	if cfg.ApiToken != "" {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(cfg.ApiToken))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	var nz nezhaV1Resp
	if err := json.Unmarshal(body, &nz); err != nil {
		return nil, err
	}
	if !nz.Success || nz.Data == nil {
		return nil, errors.New("not a valid Nezha v1 response")
	}
	return convertNezhaItems(cfg, "nezha_v1", nz.Data), nil
}

func convertNezhaItems(cfg FetchConfig, provider string, items []nezhaServerItem) []ProbeNode {
	nodes := make([]ProbeNode, 0, len(items))
	for _, it := range items {
		cpu := it.Status.CPU
		memUsed := it.Status.MemUsed
		diskUsed := it.Status.DiskUsed
		swapUsed := it.Status.SwapUsed
		netIn := it.Status.NetInSpeed
		netOut := it.Status.NetOutSpeed
		totalIn := it.Status.NetInTransfer
		totalOut := it.Status.NetOutTransfer
		uptime := it.Status.Uptime
		l1, l5, l15 := it.Status.Load1, it.Status.Load5, it.Status.Load15
		tcp, udp := it.Status.TCPConnCount, it.Status.UDPConnCount

		if it.State != nil {
			cpu = it.State.CPU
			memUsed = it.State.MemUsed
			diskUsed = it.State.DiskUsed
			swapUsed = it.State.SwapUsed
			netIn = it.State.NetInSpeed
			netOut = it.State.NetOutSpeed
			totalIn = it.State.NetInTransfer
			totalOut = it.State.NetOutTransfer
			uptime = it.State.Uptime
			l1, l5, l15 = it.State.Load1, it.State.Load5, it.State.Load15
			tcp, udp = it.State.TCPConnCount, it.State.UDPConnCount
		}

		region := it.Host.CountryCode
		if region == "" && it.GeoIP != nil {
			region = it.GeoIP.CountryCode
		}
		cpuName := ""
		if len(it.Host.CPU) > 0 {
			cpuName = it.Host.CPU[0]
		}

		online, lastStr := parseNezhaOnline(it.LastActive)

		nodes = append(nodes, ProbeNode{
			ID:          fmt.Sprintf("nz-%d", it.ID),
			SourceId:    cfg.SourceId,
			SourceName:  cfg.SourceName,
			Provider:    provider,
			Name:        it.Name,
			Region:      normalizeRegion(region),
			Group:       it.Tag,
			OS:          it.Host.Platform,
			Arch:        it.Host.Arch,
			CPUName:     cpuName,
			Online:      online,
			CPUUsage:    clampPercent(cpu),
			MemUsed:     memUsed,
			MemTotal:    it.Host.MemTotal,
			MemPercent:  calcPercent(memUsed, it.Host.MemTotal),
			DiskUsed:    diskUsed,
			DiskTotal:   it.Host.DiskTotal,
			DiskPercent: calcPercent(diskUsed, it.Host.DiskTotal),
			SwapUsed:    swapUsed,
			SwapTotal:   it.Host.SwapTotal,
			NetInSpeed:  netIn,
			NetOutSpeed: netOut,
			NetTotalIn:  totalIn,
			NetTotalOut: totalOut,
			Load1:       round2(l1),
			Load5:       round2(l5),
			Load15:      round2(l15),
			Uptime:      uptime,
			TCPConns:    tcp,
			UDPConns:    udp,
			LastUpdated: lastStr,
		})
	}
	return nodes
}

// ======================= Demo Dynamic Nodes =======================

func generateDemoNodes(cfg FetchConfig) []ProbeNode {
	now := time.Now()
	t := float64(now.Unix())
	wave := func(seed, base, amp float64) float64 {
		v := base + amp*math.Sin(t/11.0+seed) + (amp*0.35)*math.Cos(t/5.0+seed*1.7)
		return clampPercent(v)
	}
	speed := func(seed float64, baseKB float64) uint64 {
		v := baseKB + baseKB*0.45*math.Abs(math.Sin(t/7.0+seed))
		return uint64(v * 1024)
	}

	const gb = uint64(1024 * 1024 * 1024)
	const tb = gb * 1024

	name := cfg.SourceName
	if name == "" {
		name = "演示探针集群"
	}

	specs := []struct {
		id, name, region, group, os, cpuName string
		cores                                int
		memGB, diskGB                        uint64
		cpuBase, memBase, diskBase           float64
		inKB, outKB                          float64
		uptimeDays                           uint64
		seed                                 float64
	}{
		{"demo-tyo", "Tokyo Edge · 01", "JP", "亚太节点", "Ubuntu 24.04", "AMD EPYC 7B13", 4, 8, 120, 24, 46, 38, 4200, 1850, 47, 1.1},
		{"demo-sin", "Singapore Core", "SG", "亚太节点", "Debian 12", "Intel Xeon Gold", 2, 4, 80, 18, 54, 44, 2900, 2100, 82, 2.4},
		{"demo-hkg", "Hong Kong CN2", "HK", "亚太节点", "Debian 12", "AMD EPYC 9654", 2, 4, 60, 35, 62, 51, 6100, 3400, 29, 3.7},
		{"demo-fra", "Frankfurt Vault", "DE", "欧洲节点", "Ubuntu 24.04", "AMD Ryzen 9 7950X", 8, 16, 400, 12, 31, 27, 1600, 920, 118, 5.2},
	}

	nodes := make([]ProbeNode, 0, len(specs))
	for _, s := range specs {
		cpu := round1(wave(s.seed, s.cpuBase, 9))
		memPct := round1(wave(s.seed+1.3, s.memBase, 3.5))
		diskPct := round1(s.diskBase)
		memTotal := s.memGB * gb
		diskTotal := s.diskGB * gb
		memUsed := uint64(float64(memTotal) * memPct / 100.0)
		diskUsed := uint64(float64(diskTotal) * diskPct / 100.0)
		nodes = append(nodes, ProbeNode{
			ID:          s.id,
			SourceId:    cfg.SourceId,
			SourceName:  name,
			Provider:    "demo",
			Name:        s.name,
			Region:      s.region,
			Group:       s.group,
			Tags:        []string{"Demo", "SSD"},
			OS:          s.os,
			Arch:        "x86_64",
			CPUName:     s.cpuName,
			CPUCores:    s.cores,
			Online:      true,
			CPUUsage:    cpu,
			MemUsed:     memUsed,
			MemTotal:    memTotal,
			MemPercent:  memPct,
			DiskUsed:    diskUsed,
			DiskTotal:   diskTotal,
			DiskPercent: diskPct,
			NetInSpeed:  speed(s.seed, s.inKB),
			NetOutSpeed: speed(s.seed+2.1, s.outKB),
			NetTotalIn:  uint64(float64(tb) * (0.4 + s.seed*0.18)),
			NetTotalOut: uint64(float64(tb) * (0.25 + s.seed*0.12)),
			Load1:       round2(cpu / 32.0),
			Load5:       round2(cpu / 36.0),
			Load15:      round2(cpu / 40.0),
			Uptime:      s.uptimeDays*86400 + uint64(now.Unix()%86400),
			Temp:        round1(38 + cpu*0.35),
			TCPConns:    40 + int(cpu*2),
			UDPConns:    8 + int(s.seed*3),
			LastUpdated: now.Format(time.RFC3339),
		})
	}
	return nodes
}

// ======================= Helpers =======================

func ComputeSummary(nodes []ProbeNode) Summary {
	s := Summary{TotalNodes: len(nodes)}
	var cpuSum, memSum float64
	for _, n := range nodes {
		if n.Online {
			s.OnlineNodes++
			s.TotalNetIn += n.NetInSpeed
			s.TotalNetOut += n.NetOutSpeed
			cpuSum += n.CPUUsage
			memSum += n.MemPercent
		} else {
			s.OfflineNodes++
		}
	}
	if s.OnlineNodes > 0 {
		s.AvgCPU = round1(cpuSum / float64(s.OnlineNodes))
		s.AvgMem = round1(memSum / float64(s.OnlineNodes))
	}
	return s
}

func normalizeRegion(r string) string {
	r = strings.TrimSpace(r)
	if len(r) == 2 {
		return strings.ToUpper(r)
	}
	return r
}

func splitTags(raw string) []string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return []string{}
	}
	sep := ";"
	if !strings.Contains(raw, ";") && strings.Contains(raw, ",") {
		sep = ","
	}
	parts := strings.Split(raw, sep)
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

func clampPercent(v float64) float64 {
	if math.IsNaN(v) || v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return round1(v)
}

func calcPercent(used, total uint64) float64 {
	if total == 0 {
		return 0
	}
	return clampPercent(float64(used) * 100.0 / float64(total))
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }
func round2(v float64) float64 { return math.Round(v*100) / 100 }

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func normalizeSizeFromKiB(v uint64) uint64 {
	if v == 0 {
		return 0
	}
	// 大于 128 GiB 按字节处理，否则按 KiB -> Bytes
	if v > 128*1024*1024 {
		return v
	}
	return v * 1024
}

func normalizeSizeFromMiB(v uint64) uint64 {
	if v == 0 {
		return 0
	}
	// 大于 16 TiB 的 MiB 计数不太可能，视为已是 Bytes
	if v > 16*1024*1024 {
		return v
	}
	return v * 1024 * 1024
}

func toInt64(v interface{}) (int64, bool) {
	switch n := v.(type) {
	case float64:
		return int64(n), true
	case int64:
		return n, true
	case int:
		return int64(n), true
	case string:
		i, err := strconv.ParseInt(strings.TrimSpace(n), 10, 64)
		return i, err == nil
	default:
		return 0, false
	}
}

func parseUptimeSeconds(v interface{}) uint64 {
	if v == nil {
		return 0
	}
	if n, ok := toInt64(v); ok && n > 0 {
		return uint64(n)
	}
	if s, ok := v.(string); ok {
		s = strings.ToLower(strings.TrimSpace(s))
		if strings.Contains(s, "day") || strings.Contains(s, "天") {
			fields := strings.Fields(s)
			if len(fields) > 0 {
				numStr := strings.TrimRight(fields[0], "天days")
				if d, err := strconv.ParseUint(numStr, 10, 64); err == nil {
					return d * 86400
				}
			}
		}
	}
	return 0
}

func isRecentTimestamp(ts string, window time.Duration) bool {
	if ts == "" {
		return false
	}
	formats := []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05"}
	for _, layout := range formats {
		if t, err := time.Parse(layout, ts); err == nil {
			return time.Since(t) <= window
		}
	}
	return false
}

func parseNezhaOnline(lastActive any) (bool, string) {
	if lastActive == nil {
		return false, ""
	}
	if ts, ok := toInt64(lastActive); ok && ts > 0 {
		t := time.Unix(ts, 0)
		return time.Since(t) <= 60*time.Second, t.Format(time.RFC3339)
	}
	if s, ok := lastActive.(string); ok {
		return isRecentTimestamp(s, 60*time.Second), s
	}
	return false, ""
}
