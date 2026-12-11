package probe

// ProbeNode 统一归一化后的 VPS 探针节点结构
type ProbeNode struct {
	ID          string   `json:"id"`
	SourceId    uint     `json:"sourceId"`
	SourceName  string   `json:"sourceName"`
	Provider    string   `json:"provider"`
	Name        string   `json:"name"`
	Region      string   `json:"region"` // 国家/地区代码或简称，如 JP, SG, US, HK, DE, CN
	Group       string   `json:"group"`
	Tags        []string `json:"tags"`
	OS          string   `json:"os"`
	Arch        string   `json:"arch"`
	CPUName     string   `json:"cpuName"`
	CPUCores    int      `json:"cpuCores"`
	Online      bool     `json:"online"`
	CPUUsage    float64  `json:"cpuUsage"`    // 0-100
	MemUsed     uint64   `json:"memUsed"`     // bytes
	MemTotal    uint64   `json:"memTotal"`    // bytes
	MemPercent  float64  `json:"memPercent"`  // 0-100
	DiskUsed    uint64   `json:"diskUsed"`    // bytes
	DiskTotal   uint64   `json:"diskTotal"`   // bytes
	DiskPercent float64  `json:"diskPercent"` // 0-100
	SwapUsed    uint64   `json:"swapUsed"`    // bytes
	SwapTotal   uint64   `json:"swapTotal"`   // bytes
	NetInSpeed  uint64   `json:"netInSpeed"`  // bytes/s
	NetOutSpeed uint64   `json:"netOutSpeed"` // bytes/s
	NetTotalIn  uint64   `json:"netTotalIn"`  // bytes
	NetTotalOut uint64   `json:"netTotalOut"` // bytes
	Load1       float64  `json:"load1"`
	Load5       float64  `json:"load5"`
	Load15      float64  `json:"load15"`
	Uptime      uint64   `json:"uptime"` // seconds
	Temp        float64  `json:"temp"`   // Celsius
	TCPConns    int      `json:"tcpConns"`
	UDPConns    int      `json:"udpConns"`
	LastUpdated string   `json:"lastUpdated"`
	ExpiredAt   string   `json:"expiredAt,omitempty"`
}

// FetchConfig 探针拉取参数
type FetchConfig struct {
	SourceId           uint
	SourceName         string
	Provider           string
	BaseUrl            string
	ApiToken           string
	InsecureSkipVerify bool
}

// FetchResult 单源拉取结果
type FetchResult struct {
	DetectedProvider string      `json:"detectedProvider"`
	Nodes            []ProbeNode `json:"nodes"`
	Error            string      `json:"error,omitempty"`
}

// Summary 汇总统计
type Summary struct {
	TotalNodes   int     `json:"totalNodes"`
	OnlineNodes  int     `json:"onlineNodes"`
	OfflineNodes int     `json:"offlineNodes"`
	TotalNetIn   uint64  `json:"totalNetIn"`
	TotalNetOut  uint64  `json:"totalNetOut"`
	AvgCPU       float64 `json:"avgCpu"`
	AvgMem       float64 `json:"avgMem"`
}
