package serviceMonitor

import (
	"sun-panel/api/api_v1/middleware"
	apiSM "sun-panel/api/api_v1/serviceMonitor"

	"github.com/gin-gonic/gin"
)

func Init(router *gin.RouterGroup) {
	api := apiSM.ServiceMonitorApi{}

	rLogin := router.Group("/serviceMonitor", middleware.LoginInterceptor)
	{
		rLogin.POST("/save", api.Save)
		rLogin.POST("/delete", api.Delete)
		rLogin.POST("/checkNow", api.CheckNow)
	}

	rPublic := router.Group("/serviceMonitor", middleware.PublicModeInterceptor)
	{
		rPublic.POST("/list", api.List)
		rPublic.POST("/checkCards", api.CheckCards)
	}
}
