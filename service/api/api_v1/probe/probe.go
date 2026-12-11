package probe

import (
	"sun-panel/api/api_v1/common/apiReturn"
	"sun-panel/api/api_v1/common/base"
	"sun-panel/biz"
	probeLib "sun-panel/lib/probe"
	"sun-panel/models"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
)

type ProbeApi struct{}

func (a *ProbeApi) ListSources(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	list, err := biz.Probe.ListSources(userInfo.ID)
	if err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	// 掩码返回 Token，避免明文暴露
	for i := range list {
		if list[i].ApiToken != "" {
			list[i].ApiToken = "********"
		}
	}
	apiReturn.SuccessListData(c, list, int64(len(list)))
}

func (a *ProbeApi) SaveSource(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req models.ProbeSource
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}
	if req.Name == "" {
		apiReturn.ErrorParamFomat(c, "探针名称不能为空")
		return
	}
	if req.Provider != "demo" && req.BaseUrl == "" {
		apiReturn.ErrorParamFomat(c, "探针地址不能为空")
		return
	}
	saved, err := biz.Probe.SaveSource(userInfo.ID, req)
	if err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	if saved.ApiToken != "" {
		saved.ApiToken = "********"
	}
	apiReturn.SuccessData(c, saved)
}

func (a *ProbeApi) DeleteSource(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req struct {
		Ids []uint `json:"ids"`
	}
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}
	if err := biz.Probe.DeleteSource(userInfo.ID, req.Ids); err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	apiReturn.Success(c)
}

func (a *ProbeApi) TestConnection(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req struct {
		ID                 uint   `json:"id"`
		Provider           string `json:"provider"`
		BaseUrl            string `json:"baseUrl"`
		ApiToken           string `json:"apiToken"`
		InsecureSkipVerify bool   `json:"insecureSkipVerify"`
	}
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}

	token := req.ApiToken
	if token == "********" && req.ID > 0 {
		if list, err := biz.Probe.ListSources(userInfo.ID); err == nil {
			for _, item := range list {
				if item.ID == req.ID {
					token = item.ApiToken
					break
				}
			}
		}
	}

	res := biz.Probe.TestConnection(probeLib.FetchConfig{
		SourceId:           req.ID,
		SourceName:         "测试连接",
		Provider:           req.Provider,
		BaseUrl:            req.BaseUrl,
		ApiToken:           token,
		InsecureSkipVerify: req.InsecureSkipVerify,
	})
	apiReturn.SuccessData(c, gin.H{
		"ok":               res.Error == "",
		"detectedProvider": res.DetectedProvider,
		"nodeCount":        len(res.Nodes),
		"error":            res.Error,
	})
}

func (a *ProbeApi) GetNodes(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req struct {
		SourceId           uint `json:"sourceId"`
		Force              bool `json:"force"`
		IncludeDemoIfEmpty bool `json:"includeDemoIfEmpty"`
	}
	_ = c.ShouldBindBodyWith(&req, binding.JSON)

	data := biz.Probe.GetNodes(userInfo.ID, req.SourceId, req.Force, req.IncludeDemoIfEmpty)
	apiReturn.SuccessData(c, data)
}
