package models

import "time"

// ServiceMonitor 服务与端口健康监测配置
type ServiceMonitor struct {
	BaseModel
	UserId             uint   `gorm:"index" json:"userId"`
	Name               string `gorm:"type:varchar(120)" json:"name"`
	CheckType          string `gorm:"type:varchar(16);default:'http'" json:"checkType"` // http | tcp
	Target             string `gorm:"type:varchar(500)" json:"target"`                  // https://example.com 或 example.com:443
	Port               int    `gorm:"default:0" json:"port"`                            // 可选端口，TCP 时可与 Target 拼接
	Method             string `gorm:"type:varchar(16);default:'GET'" json:"method"`     // GET | HEAD
	ExpectedStatus     string `gorm:"type:varchar(64);default:'2xx,3xx'" json:"expectedStatus"`
	TimeoutSec         int    `gorm:"default:5" json:"timeoutSec"`
	IntervalSec        int    `gorm:"default:60" json:"intervalSec"`
	CheckSSL           bool   `gorm:"default:true" json:"checkSsl"`
	InsecureSkipVerify bool   `gorm:"default:false" json:"insecureSkipVerify"`
	Enabled            bool   `gorm:"default:true" json:"enabled"`
	GroupName          string `gorm:"type:varchar(64)" json:"groupName"`
	ItemIconId         uint   `gorm:"index;default:0" json:"itemIconId"` // 可选关联卡片 ID
	Sort               int    `gorm:"default:0" json:"sort"`
}

// ServiceMonitorLog 服务拨测历史心跳记录
type ServiceMonitorLog struct {
	ID           uint      `gorm:"primarykey" json:"id"`
	MonitorId    uint      `gorm:"index" json:"monitorId"`
	Status       string    `gorm:"type:varchar(16)" json:"status"` // up | degraded | down
	LatencyMs    int64     `json:"latencyMs"`
	StatusCode   int       `json:"statusCode"`
	SSLDaysLeft  int       `gorm:"default:-1" json:"sslDaysLeft"` // -1 表示未检测或非 TLS
	SSLExpiresAt string    `gorm:"type:varchar(40)" json:"sslExpiresAt"`
	SSLIssuer    string    `gorm:"type:varchar(160)" json:"sslIssuer"`
	Message      string    `gorm:"type:varchar(300)" json:"message"`
	CheckedAt    time.Time `gorm:"index" json:"checkedAt"`
}
