package probe

import (
	"sun-panel/api/api_v1/middleware"
	apiProbe "sun-panel/api/api_v1/probe"

	"github.com/gin-gonic/gin"
)

func Init(router *gin.RouterGroup) {
	api := apiProbe.ProbeApi{}

	rLogin := router.Group("/probe", middleware.LoginInterceptor)
	{
		rLogin.POST("/source/list", api.ListSources)
		rLogin.POST("/source/save", api.SaveSource)
		rLogin.POST("/source/delete", api.DeleteSource)
		rLogin.POST("/source/test", api.TestConnection)
	}

	rPublic := router.Group("/probe", middleware.PublicModeInterceptor)
	{
		rPublic.POST("/nodes", api.GetNodes)
	}
}
