package serviceMonitor

import (
	"sun-panel/api/api_v1/common/apiReturn"
	"sun-panel/api/api_v1/common/base"
	"sun-panel/biz"
	"sun-panel/lib/serviceCheck"
	"sun-panel/models"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
)

type ServiceMonitorApi struct{}

func (a *ServiceMonitorApi) List(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	resp, err := biz.ServiceMonitor.ListWithStatus(userInfo.ID)
	if err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	apiReturn.SuccessData(c, resp)
}

func (a *ServiceMonitorApi) Save(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req models.ServiceMonitor
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}
	if req.Name == "" || req.Target == "" {
		apiReturn.ErrorParamFomat(c, "监测名称和目标地址不能为空")
		return
	}
	saved, err := biz.ServiceMonitor.Save(userInfo.ID, req)
	if err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	apiReturn.SuccessData(c, saved)
}

func (a *ServiceMonitorApi) Delete(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req struct {
		Ids []uint `json:"ids"`
	}
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}
	if err := biz.ServiceMonitor.Delete(userInfo.ID, req.Ids); err != nil {
		apiReturn.ErrorDatabase(c, err.Error())
		return
	}
	apiReturn.Success(c)
}

// CheckNow 支持按 ID 立即复测、全量复测，或传入临时 target 实时测试
func (a *ServiceMonitorApi) CheckNow(c *gin.Context) {
	userInfo, _ := base.GetCurrentUserInfo(c)
	var req struct {
		ID                 uint   `json:"id"`
		CheckAll           bool   `json:"checkAll"`
		CheckType          string `json:"checkType"`
		Target             string `json:"target"`
		Port               int    `json:"port"`
		Method             string `json:"method"`
		ExpectedStatus     string `json:"expectedStatus"`
		TimeoutSec         int    `json:"timeoutSec"`
		CheckSSL           bool   `json:"checkSsl"`
		InsecureSkipVerify bool   `json:"insecureSkipVerify"`
	}
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}

	if req.CheckAll {
		if err := biz.ServiceMonitor.CheckAllNow(userInfo.ID); err != nil {
			apiReturn.ErrorDatabase(c, err.Error())
			return
		}
		resp, _ := biz.ServiceMonitor.ListWithStatus(userInfo.ID)
		apiReturn.SuccessData(c, resp)
		return
	}

	if req.ID > 0 {
		res, err := biz.ServiceMonitor.CheckOneById(userInfo.ID, req.ID)
		if err != nil {
			apiReturn.ErrorDatabase(c, err.Error())
			return
		}
		apiReturn.SuccessData(c, res)
		return
	}

	// 临时试测（如在编辑弹窗中点击「立即测试」）
	if req.Target == "" {
		apiReturn.ErrorParamFomat(c, "目标地址不能为空")
		return
	}
	res := serviceCheck.Execute(serviceCheck.CheckRequest{
		CheckType:          req.CheckType,
		Target:             req.Target,
		Port:               req.Port,
		Method:             req.Method,
		ExpectedStatus:     req.ExpectedStatus,
		TimeoutSec:         req.TimeoutSec,
		CheckSSL:           req.CheckSSL,
		InsecureSkipVerify: req.InsecureSkipVerify,
	})
	apiReturn.SuccessData(c, res)
}

// CheckCards 批量检测开启健康状态的导航卡片
func (a *ServiceMonitorApi) CheckCards(c *gin.Context) {
	var req struct {
		Targets []biz.CardCheckTarget `json:"targets"`
		Force   bool                  `json:"force"`
	}
	if err := c.ShouldBindBodyWith(&req, binding.JSON); err != nil {
		apiReturn.ErrorParamFomat(c, err.Error())
		return
	}
	results := biz.ServiceMonitor.CheckCards(req.Targets, req.Force)
	apiReturn.SuccessData(c, gin.H{"list": results})
}
