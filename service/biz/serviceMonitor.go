package biz

import (
	"fmt"
	"math"
	"strings"
	"sun-panel/global"
	"sun-panel/lib/serviceCheck"
	"sun-panel/models"
	"sync"
	"time"
)

const maxHeartbeatHistory = 30

type ServiceMonitorType struct {
	mu           sync.RWMutex
	lastChecked  map[uint]time.Time
	cardCache    map[string]cardHealthCacheEntry
	schedulerRun bool
}

type cardHealthCacheEntry struct {
	result    serviceCheck.CheckResult
	fetchedAt time.Time
}

type HeartbeatPoint struct {
	Status       string `json:"status"`
	LatencyMs    int64  `json:"latencyMs"`
	StatusCode   int    `json:"statusCode"`
	SSLDaysLeft  int    `json:"sslDaysLeft"`
	SSLExpiresAt string `json:"sslExpiresAt"`
	Message      string `json:"message"`
	CheckedAt    string `json:"checkedAt"`
}

type ServiceMonitorItemView struct {
	models.ServiceMonitor
	Status         string           `json:"status"` // up | degraded | down | pending
	LatencyMs      int64            `json:"latencyMs"`
	StatusCode     int              `json:"statusCode"`
	SSLDaysLeft    int              `json:"sslDaysLeft"`
	SSLExpiresAt   string           `json:"sslExpiresAt"`
	SSLIssuer      string           `json:"sslIssuer"`
	LastMessage    string           `json:"lastMessage"`
	LastCheckedAt  string           `json:"lastCheckedAt"`
	UptimePercent  float64          `json:"uptimePercent"`
	AvgLatencyMs   int64            `json:"avgLatencyMs"`
	Heartbeats     []HeartbeatPoint `json:"heartbeats"`
}

type ServiceMonitorListResp struct {
	Summary ServiceMonitorSummary    `json:"summary"`
	List    []ServiceMonitorItemView `json:"list"`
}

type ServiceMonitorSummary struct {
	Total         int     `json:"total"`
	Up            int     `json:"up"`
	Degraded      int     `json:"degraded"`
	Down          int     `json:"down"`
	AvgUptime     float64 `json:"avgUptime"`
	AvgLatencyMs  int64   `json:"avgLatencyMs"`
	ExpiringSSL   int     `json:"expiringSsl"`
}

type CardCheckTarget struct {
	Key        string `json:"key"`
	CheckType  string `json:"checkType"` // http | tcp
	Target     string `json:"target"`
	Port       int    `json:"port"`
	CheckSSL   bool   `json:"checkSsl"`
	TimeoutSec int    `json:"timeoutSec"`
}

type CardCheckResultItem struct {
	Key          string `json:"key"`
	Status       string `json:"status"`
	LatencyMs    int64  `json:"latencyMs"`
	StatusCode   int    `json:"statusCode"`
	SSLDaysLeft  int    `json:"sslDaysLeft"`
	SSLExpiresAt string `json:"sslExpiresAt"`
	Message      string `json:"message"`
	CheckedAt    string `json:"checkedAt"`
}

func (s *ServiceMonitorType) initMaps() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.lastChecked == nil {
		s.lastChecked = make(map[uint]time.Time)
	}
	if s.cardCache == nil {
		s.cardCache = make(map[string]cardHealthCacheEntry)
	}
}

// StartScheduler 启动后台服务/端口定时拨测协程
func (s *ServiceMonitorType) StartScheduler() {
	s.initMaps()
	s.mu.Lock()
	if s.schedulerRun {
		s.mu.Unlock()
		return
	}
	s.schedulerRun = true
	s.mu.Unlock()

	go func() {
		// 启动 2 秒后执行首轮检查
		time.Sleep(2 * time.Second)
		s.runDueChecks()

		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			s.runDueChecks()
		}
	}()
}

func (s *ServiceMonitorType) runDueChecks() {
	if global.Db == nil {
		return
	}
	var monitors []models.ServiceMonitor
	if err := global.Db.Where("enabled = ?", true).Find(&monitors).Error; err != nil {
		return
	}
	if len(monitors) == 0 {
		return
	}

	now := time.Now()
	var due []models.ServiceMonitor
	s.mu.RLock()
	for _, m := range monitors {
		interval := m.IntervalSec
		if interval < 15 {
			interval = 60
		}
		last, ok := s.lastChecked[m.ID]
		if !ok || now.Sub(last) >= time.Duration(interval)*time.Second {
			due = append(due, m)
		}
	}
	s.mu.RUnlock()

	if len(due) == 0 {
		return
	}

	sem := make(chan struct{}, 12)
	var wg sync.WaitGroup
	for _, m := range due {
		wg.Add(1)
		go func(mon models.ServiceMonitor) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			s.CheckAndRecord(mon)
		}(m)
	}
	wg.Wait()
}

// CheckAndRecord 执行单条监测并落库（自动保留最近 maxHeartbeatHistory 条）
func (s *ServiceMonitorType) CheckAndRecord(m models.ServiceMonitor) serviceCheck.CheckResult {
	s.initMaps()
	res := serviceCheck.Execute(serviceCheck.CheckRequest{
		CheckType:          m.CheckType,
		Target:             m.Target,
		Port:               m.Port,
		Method:             m.Method,
		ExpectedStatus:     m.ExpectedStatus,
		TimeoutSec:         m.TimeoutSec,
		CheckSSL:           m.CheckSSL,
		InsecureSkipVerify: m.InsecureSkipVerify,
	})

	s.mu.Lock()
	s.lastChecked[m.ID] = time.Now()
	s.mu.Unlock()

	if m.ID > 0 && global.Db != nil {
		logEntry := models.ServiceMonitorLog{
			MonitorId:    m.ID,
			Status:       res.Status,
			LatencyMs:    res.LatencyMs,
			StatusCode:   res.StatusCode,
			SSLDaysLeft:  res.SSLDaysLeft,
			SSLExpiresAt: res.SSLExpiresAt,
			SSLIssuer:    res.SSLIssuer,
			Message:      res.Message,
			CheckedAt:    res.CheckedAt,
		}
		_ = global.Db.Create(&logEntry).Error

		// 裁剪旧记录，只保留最近 maxHeartbeatHistory 条
		var keepIDs []uint
		global.Db.Model(&models.ServiceMonitorLog{}).
			Where("monitor_id = ?", m.ID).
			Order("id desc").
			Limit(maxHeartbeatHistory).
			Pluck("id", &keepIDs)
		if len(keepIDs) >= maxHeartbeatHistory {
			minKeepID := keepIDs[len(keepIDs)-1]
			global.Db.Where("monitor_id = ? AND id < ?", m.ID, minKeepID).Delete(&models.ServiceMonitorLog{})
		}
	}

	return res
}

func (s *ServiceMonitorType) ListWithStatus(userId uint) (ServiceMonitorListResp, error) {
	var monitors []models.ServiceMonitor
	if err := global.Db.Where("user_id = ?", userId).Order("sort asc, id asc").Find(&monitors).Error; err != nil {
		return ServiceMonitorListResp{}, err
	}

	resp := ServiceMonitorListResp{
		List: make([]ServiceMonitorItemView, 0, len(monitors)),
	}
	if len(monitors) == 0 {
		return resp, nil
	}

	ids := make([]uint, 0, len(monitors))
	for _, m := range monitors {
		ids = append(ids, m.ID)
	}

	var logs []models.ServiceMonitorLog
	_ = global.Db.Where("monitor_id IN ?", ids).Order("id asc").Find(&logs).Error
	logsByMonitor := make(map[uint][]models.ServiceMonitorLog)
	for _, l := range logs {
		logsByMonitor[l.MonitorId] = append(logsByMonitor[l.MonitorId], l)
	}

	var uptimeSum float64
	var uptimeCount int
	var latSum int64
	var latCount int64

	for _, m := range monitors {
		view := ServiceMonitorItemView{
			ServiceMonitor: m,
			Status:         "pending",
			SSLDaysLeft:    -1,
			Heartbeats:     make([]HeartbeatPoint, 0),
		}
		mlogs := logsByMonitor[m.ID]
		if len(mlogs) > maxHeartbeatHistory {
			mlogs = mlogs[len(mlogs)-maxHeartbeatHistory:]
		}

		upCount := 0
		var mLatSum int64
		var mLatCount int64
		for _, l := range mlogs {
			if l.Status == "up" || l.Status == "degraded" {
				upCount++
			}
			if l.LatencyMs > 0 {
				mLatSum += l.LatencyMs
				mLatCount++
			}
			view.Heartbeats = append(view.Heartbeats, HeartbeatPoint{
				Status:       l.Status,
				LatencyMs:    l.LatencyMs,
				StatusCode:   l.StatusCode,
				SSLDaysLeft:  l.SSLDaysLeft,
				SSLExpiresAt: l.SSLExpiresAt,
				Message:      l.Message,
				CheckedAt:    l.CheckedAt.Format("01-02 15:04:05"),
			})
		}

		if len(mlogs) > 0 {
			last := mlogs[len(mlogs)-1]
			view.Status = last.Status
			view.LatencyMs = last.LatencyMs
			view.StatusCode = last.StatusCode
			view.SSLDaysLeft = last.SSLDaysLeft
			view.SSLExpiresAt = last.SSLExpiresAt
			view.SSLIssuer = last.SSLIssuer
			view.LastMessage = last.Message
			view.LastCheckedAt = last.CheckedAt.Format("15:04:05")
			view.UptimePercent = math.Round(float64(upCount)*1000.0/float64(len(mlogs))) / 10.0
			uptimeSum += view.UptimePercent
			uptimeCount++
		}
		if mLatCount > 0 {
			view.AvgLatencyMs = mLatSum / mLatCount
			latSum += view.AvgLatencyMs
			latCount++
		}

		if m.Enabled {
			resp.Summary.Total++
			switch view.Status {
			case "up":
				resp.Summary.Up++
			case "degraded":
				resp.Summary.Degraded++
			case "down":
				resp.Summary.Down++
			}
			if view.SSLDaysLeft >= 0 && view.SSLDaysLeft <= 14 {
				resp.Summary.ExpiringSSL++
			}
		}

		resp.List = append(resp.List, view)
	}

	if uptimeCount > 0 {
		resp.Summary.AvgUptime = math.Round(uptimeSum*10.0/float64(uptimeCount)) / 10.0
	}
	if latCount > 0 {
		resp.Summary.AvgLatencyMs = latSum / latCount
	}

	return resp, nil
}

func (s *ServiceMonitorType) Save(userId uint, m models.ServiceMonitor) (models.ServiceMonitor, error) {
	m.UserId = userId
	m.Name = strings.TrimSpace(m.Name)
	m.Target = strings.TrimSpace(m.Target)
	m.CheckType = strings.ToLower(strings.TrimSpace(m.CheckType))
	if m.CheckType != "tcp" {
		m.CheckType = "http"
	}
	if m.Method == "" {
		m.Method = "GET"
	}
	if m.ExpectedStatus == "" {
		m.ExpectedStatus = "2xx,3xx"
	}
	if m.TimeoutSec <= 0 {
		m.TimeoutSec = 5
	}
	if m.IntervalSec < 15 {
		m.IntervalSec = 60
	}

	if m.ID == 0 {
		if err := global.Db.Create(&m).Error; err != nil {
			return m, err
		}
	} else {
		var existing models.ServiceMonitor
		if err := global.Db.Where("id = ? AND user_id = ?", m.ID, userId).First(&existing).Error; err != nil {
			return m, err
		}
		existing.Name = m.Name
		existing.CheckType = m.CheckType
		existing.Target = m.Target
		existing.Port = m.Port
		existing.Method = m.Method
		existing.ExpectedStatus = m.ExpectedStatus
		existing.TimeoutSec = m.TimeoutSec
		existing.IntervalSec = m.IntervalSec
		existing.CheckSSL = m.CheckSSL
		existing.InsecureSkipVerify = m.InsecureSkipVerify
		existing.Enabled = m.Enabled
		existing.GroupName = m.GroupName
		existing.ItemIconId = m.ItemIconId
		existing.Sort = m.Sort
		if err := global.Db.Save(&existing).Error; err != nil {
			return m, err
		}
		m = existing
	}

	// 保存后立即异步拨测一次
	if m.Enabled {
		go s.CheckAndRecord(m)
	}

	return m, nil
}

func (s *ServiceMonitorType) Delete(userId uint, ids []uint) error {
	if len(ids) == 0 {
		return nil
	}
	if err := global.Db.Where("user_id = ? AND id IN ?", userId, ids).Delete(&models.ServiceMonitor{}).Error; err != nil {
		return err
	}
	_ = global.Db.Where("monitor_id IN ?", ids).Delete(&models.ServiceMonitorLog{}).Error
	return nil
}

func (s *ServiceMonitorType) CheckAllNow(userId uint) error {
	var monitors []models.ServiceMonitor
	if err := global.Db.Where("user_id = ? AND enabled = ?", userId, true).Find(&monitors).Error; err != nil {
		return err
	}
	sem := make(chan struct{}, 10)
	var wg sync.WaitGroup
	for _, m := range monitors {
		wg.Add(1)
		go func(mon models.ServiceMonitor) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			s.CheckAndRecord(mon)
		}(m)
	}
	wg.Wait()
	return nil
}

func (s *ServiceMonitorType) CheckOneById(userId uint, monitorId uint) (*serviceCheck.CheckResult, error) {
	var m models.ServiceMonitor
	if err := global.Db.Where("id = ? AND user_id = ?", monitorId, userId).First(&m).Error; err != nil {
		return nil, err
	}
	res := s.CheckAndRecord(m)
	return &res, nil
}

// CheckCards 批量检测开启了内嵌健康状态的导航卡片（带 30 秒缓存）
func (s *ServiceMonitorType) CheckCards(targets []CardCheckTarget, force bool) []CardCheckResultItem {
	s.initMaps()
	if len(targets) == 0 {
		return []CardCheckResultItem{}
	}
	if len(targets) > 40 {
		targets = targets[:40]
	}

	results := make([]CardCheckResultItem, len(targets))
	sem := make(chan struct{}, 10)
	var wg sync.WaitGroup

	for i, tgt := range targets {
		wg.Add(1)
		go func(idx int, t CardCheckTarget) {
			defer wg.Done()
			cacheKey := fmt.Sprintf("%s|%s|%d|%v", strings.ToLower(t.CheckType), strings.TrimSpace(t.Target), t.Port, t.CheckSSL)

			if !force {
				s.mu.RLock()
				cached, ok := s.cardCache[cacheKey]
				s.mu.RUnlock()
				if ok && time.Since(cached.fetchedAt) < 30*time.Second {
					results[idx] = toCardResultItem(t.Key, cached.result)
					return
				}
			}

			sem <- struct{}{}
			defer func() { <-sem }()

			timeout := t.TimeoutSec
			if timeout <= 0 || timeout > 8 {
				timeout = 4
			}
			res := serviceCheck.Execute(serviceCheck.CheckRequest{
				CheckType:          t.CheckType,
				Target:             t.Target,
				Port:               t.Port,
				Method:             "GET",
				ExpectedStatus:     "2xx,3xx",
				TimeoutSec:         timeout,
				CheckSSL:           t.CheckSSL,
				InsecureSkipVerify: false,
			})

			s.mu.Lock()
			s.cardCache[cacheKey] = cardHealthCacheEntry{
				result:    res,
				fetchedAt: time.Now(),
			}
			s.mu.Unlock()

			results[idx] = toCardResultItem(t.Key, res)
		}(i, tgt)
	}
	wg.Wait()
	return results
}

func toCardResultItem(key string, res serviceCheck.CheckResult) CardCheckResultItem {
	return CardCheckResultItem{
		Key:          key,
		Status:       res.Status,
		LatencyMs:    res.LatencyMs,
		StatusCode:   res.StatusCode,
		SSLDaysLeft:  res.SSLDaysLeft,
		SSLExpiresAt: res.SSLExpiresAt,
		Message:      res.Message,
		CheckedAt:    res.CheckedAt.Format("15:04:05"),
	}
}
