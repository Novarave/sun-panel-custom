package biz

import (
	"fmt"
	"sort"
	"strings"
	"sun-panel/global"
	"sun-panel/lib/probe"
	"sun-panel/models"
	"sync"
	"time"
)

type ProbeType struct {
	mu    sync.RWMutex
	cache map[uint]probeSourceCache
}

type probeSourceCache struct {
	result    probe.FetchResult
	fetchedAt time.Time
}

type ProbeNodesResponse struct {
	HasSources bool              `json:"hasSources"`
	IsDemo     bool              `json:"isDemo"`
	Summary    probe.Summary     `json:"summary"`
	Nodes      []probe.ProbeNode `json:"nodes"`
	Errors     []ProbeSourceErr  `json:"errors,omitempty"`
	UpdatedAt  string            `json:"updatedAt"`
}

type ProbeSourceErr struct {
	SourceId   uint   `json:"sourceId"`
	SourceName string `json:"sourceName"`
	Error      string `json:"error"`
}

func (p *ProbeType) ensureCache() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.cache == nil {
		p.cache = make(map[uint]probeSourceCache)
	}
}

func (p *ProbeType) ListSources(userId uint) ([]models.ProbeSource, error) {
	var list []models.ProbeSource
	err := global.Db.Where("user_id = ?", userId).Order("sort asc, id asc").Find(&list).Error
	return list, err
}

func (p *ProbeType) SaveSource(userId uint, src models.ProbeSource) (models.ProbeSource, error) {
	src.UserId = userId
	src.Name = strings.TrimSpace(src.Name)
	src.BaseUrl = strings.TrimRight(strings.TrimSpace(src.BaseUrl), "/")
	src.Provider = strings.ToLower(strings.TrimSpace(src.Provider))
	if src.Provider == "" {
		src.Provider = "auto"
	}
	if src.RefreshInterval < 5 {
		src.RefreshInterval = 15
	}

	if src.ID == 0 {
		if err := global.Db.Create(&src).Error; err != nil {
			return src, err
		}
	} else {
		var existing models.ProbeSource
		if err := global.Db.Where("id = ? AND user_id = ?", src.ID, userId).First(&existing).Error; err != nil {
			return src, err
		}
		// 若前端未修改 token（留空且已有旧 token，或传入掩码占位），保留原 token
		if src.ApiToken == "********" {
			src.ApiToken = existing.ApiToken
		}
		existing.Name = src.Name
		existing.Provider = src.Provider
		existing.BaseUrl = src.BaseUrl
		existing.ApiToken = src.ApiToken
		existing.Enabled = src.Enabled
		existing.RefreshInterval = src.RefreshInterval
		existing.InsecureSkipVerify = src.InsecureSkipVerify
		existing.Sort = src.Sort
		if err := global.Db.Save(&existing).Error; err != nil {
			return src, err
		}
		src = existing
	}

	// 清除该源缓存
	p.mu.Lock()
	if p.cache != nil {
		delete(p.cache, src.ID)
	}
	p.mu.Unlock()
	return src, nil
}

func (p *ProbeType) DeleteSource(userId uint, ids []uint) error {
	if len(ids) == 0 {
		return nil
	}
	if err := global.Db.Where("user_id = ? AND id IN ?", userId, ids).Delete(&models.ProbeSource{}).Error; err != nil {
		return err
	}
	p.mu.Lock()
	if p.cache != nil {
		for _, id := range ids {
			delete(p.cache, id)
		}
	}
	p.mu.Unlock()
	return nil
}

func (p *ProbeType) TestConnection(cfg probe.FetchConfig) probe.FetchResult {
	return probe.Fetch(cfg)
}

func (p *ProbeType) GetNodes(userId uint, sourceId uint, force bool, includeDemoIfEmpty bool) ProbeNodesResponse {
	p.ensureCache()

	var sources []models.ProbeSource
	q := global.Db.Where("user_id = ? AND enabled = ?", userId, true)
	if sourceId > 0 {
		q = q.Where("id = ?", sourceId)
	}
	_ = q.Order("sort asc, id asc").Find(&sources).Error

	// 查询用户总共是否配置过探针源
	var totalCount int64
	global.Db.Model(&models.ProbeSource{}).Where("user_id = ?", userId).Count(&totalCount)

	if len(sources) == 0 {
		if totalCount == 0 && includeDemoIfEmpty {
			demoRes := probe.Fetch(probe.FetchConfig{
				SourceId:   0,
				SourceName: "演示探针集群",
				Provider:   "demo",
			})
			return ProbeNodesResponse{
				HasSources: false,
				IsDemo:     true,
				Summary:    probe.ComputeSummary(demoRes.Nodes),
				Nodes:      demoRes.Nodes,
				UpdatedAt:  time.Now().Format("15:04:05"),
			}
		}
		return ProbeNodesResponse{
			HasSources: totalCount > 0,
			IsDemo:     false,
			Summary:    probe.Summary{},
			Nodes:      []probe.ProbeNode{},
			UpdatedAt:  time.Now().Format("15:04:05"),
		}
	}

	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		allNodes = make([]probe.ProbeNode, 0)
		errs     = make([]ProbeSourceErr, 0)
	)

	for _, src := range sources {
		wg.Add(1)
		go func(s models.ProbeSource) {
			defer wg.Done()
			res := p.fetchWithCache(s, force)
			mu.Lock()
			if res.Error != "" {
				errs = append(errs, ProbeSourceErr{
					SourceId:   s.ID,
					SourceName: s.Name,
					Error:      res.Error,
				})
			}
			if len(res.Nodes) > 0 {
				allNodes = append(allNodes, res.Nodes...)
			}
			mu.Unlock()
		}(src)
	}
	wg.Wait()

	// 稳定排序：在线优先 -> SourceId -> 名称
	sort.SliceStable(allNodes, func(i, j int) bool {
		if allNodes[i].Online != allNodes[j].Online {
			return allNodes[i].Online
		}
		if allNodes[i].SourceId != allNodes[j].SourceId {
			return allNodes[i].SourceId < allNodes[j].SourceId
		}
		return allNodes[i].Name < allNodes[j].Name
	})

	isDemoOnly := len(sources) == 1 && sources[0].Provider == "demo"

	return ProbeNodesResponse{
		HasSources: true,
		IsDemo:     isDemoOnly,
		Summary:    probe.ComputeSummary(allNodes),
		Nodes:      allNodes,
		Errors:     errs,
		UpdatedAt:  time.Now().Format("15:04:05"),
	}
}

func (p *ProbeType) fetchWithCache(s models.ProbeSource, force bool) probe.FetchResult {
	ttl := time.Duration(s.RefreshInterval) * time.Second
	if ttl < 5*time.Second {
		ttl = 10 * time.Second
	}
	// Demo 节点实时波动，缓存 2 秒
	if s.Provider == "demo" {
		ttl = 2 * time.Second
	}

	if !force {
		p.mu.RLock()
		cached, ok := p.cache[s.ID]
		p.mu.RUnlock()
		if ok && time.Since(cached.fetchedAt) < ttl {
			return cached.result
		}
	}

	res := probe.Fetch(probe.FetchConfig{
		SourceId:           s.ID,
		SourceName:         fmt.Sprintf("%s", s.Name),
		Provider:           s.Provider,
		BaseUrl:            s.BaseUrl,
		ApiToken:           s.ApiToken,
		InsecureSkipVerify: s.InsecureSkipVerify,
	})

	p.mu.Lock()
	p.cache[s.ID] = probeSourceCache{
		result:    res,
		fetchedAt: time.Now(),
	}
	p.mu.Unlock()
	return res
}
