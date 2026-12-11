package models

// ProbeSource VPS探针数据源配置
type ProbeSource struct {
	BaseModel
	UserId             uint   `gorm:"index" json:"userId"`
	Name               string `gorm:"type:varchar(100)" json:"name"`
	Provider           string `gorm:"type:varchar(32)" json:"provider"` // auto | komari | serverstatus | nezha_v1 | nezha_v0 | demo
	BaseUrl            string `gorm:"type:varchar(500)" json:"baseUrl"`
	ApiToken           string `gorm:"type:varchar(500)" json:"apiToken"`
	Enabled            bool   `gorm:"default:true" json:"enabled"`
	RefreshInterval    int    `gorm:"default:15" json:"refreshInterval"` // 秒
	InsecureSkipVerify bool   `gorm:"default:false" json:"insecureSkipVerify"`
	Sort               int    `gorm:"default:0" json:"sort"`
}
