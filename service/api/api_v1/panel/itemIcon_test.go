package panel

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sun-panel/api/api_v1/common/apiData/commonApiStructs"
	"sun-panel/api/api_v1/common/apiData/panelApiStructs"
	"sun-panel/global"
	"sun-panel/lib/iniConfig"
	"sun-panel/lib/language"
	"sun-panel/models"
	"testing"

	"github.com/gin-gonic/gin"
	"gopkg.in/ini.v1"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

type apiTestResp struct {
	Code int    `json:"code"`
	Msg  string `json:"msg"`
}

func setupItemIconTestEnv(t *testing.T) *gorm.DB {
	t.Helper()
	gin.SetMode(gin.TestMode)

	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{
		NamingStrategy: schema.NamingStrategy{
			SingularTable: true,
		},
		DisableForeignKeyConstraintWhenMigrating: true,
	})
	if err != nil {
		t.Fatalf("failed to open sqlite in-memory db: %v", err)
	}

	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("failed to get sql.DB: %v", err)
	}
	// Keep a single connection so SQLite :memory: shares state across queries and transactions.
	sqlDB.SetMaxOpenConns(1)

	if err := db.AutoMigrate(&models.User{}, &models.ItemIconGroup{}, &models.ItemIcon{}); err != nil {
		t.Fatalf("failed to migrate test models: %v", err)
	}

	prevDb := global.Db
	prevLang := global.Lang
	global.Db = db
	global.Lang = &language.LangStructObj{
		LangContet: &iniConfig.IniConfig{
			Config: ini.Empty(),
		},
	}

	t.Cleanup(func() {
		global.Db = prevDb
		global.Lang = prevLang
		_ = sqlDB.Close()
	})

	return db
}

func execSaveLayoutRequest(t *testing.T, user models.User, req panelApiStructs.ItemIconSaveLayoutRequest) apiTestResp {
	t.Helper()

	body, err := json.Marshal(req)
	if err != nil {
		t.Fatalf("failed to marshal request: %v", err)
	}

	router := gin.New()
	handler := &ItemIcon{}
	router.POST("/panel/itemIcon/saveLayout", func(c *gin.Context) {
		c.Set("userInfo", user)
		handler.SaveLayout(c)
	})

	httpReq := httptest.NewRequest(http.MethodPost, "/panel/itemIcon/saveLayout", bytes.NewReader(body))
	httpReq.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httpReq)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp apiTestResp
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to decode response JSON: %v (body=%s)", err, rec.Body.String())
	}
	return resp
}

func mustCreateGroup(t *testing.T, db *gorm.DB, userId uint, title string) models.ItemIconGroup {
	t.Helper()
	g := models.ItemIconGroup{
		Title:  title,
		UserId: userId,
	}
	if err := db.Create(&g).Error; err != nil {
		t.Fatalf("failed to create group %q: %v", title, err)
	}
	return g
}

func mustCreateIcon(t *testing.T, db *gorm.DB, userId uint, groupId int, title string, sort int) models.ItemIcon {
	t.Helper()
	icon := models.ItemIcon{
		Title:           title,
		Url:             "https://example.com/" + title,
		ItemIconGroupId: groupId,
		Sort:            sort,
		UserId:          userId,
	}
	if err := db.Create(&icon).Error; err != nil {
		t.Fatalf("failed to create icon %q: %v", title, err)
	}
	return icon
}

func mustLoadIcon(t *testing.T, db *gorm.DB, id uint) models.ItemIcon {
	t.Helper()
	var icon models.ItemIcon
	if err := db.First(&icon, id).Error; err != nil {
		t.Fatalf("failed to reload icon %d: %v", id, err)
	}
	return icon
}

func TestSaveLayout_IntraGroupReorder(t *testing.T) {
	db := setupItemIconTestEnv(t)
	user := models.User{BaseModel: models.BaseModel{ID: 1}}

	g1 := mustCreateGroup(t, db, user.ID, "Core")
	i1 := mustCreateIcon(t, db, user.ID, int(g1.ID), "A", 1)
	i2 := mustCreateIcon(t, db, user.ID, int(g1.ID), "B", 2)
	i3 := mustCreateIcon(t, db, user.ID, int(g1.ID), "C", 3)

	resp := execSaveLayoutRequest(t, user, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i3.ID, Sort: 1},
					{Id: i1.ID, Sort: 2},
					{Id: i2.ID, Sort: 3},
				},
			},
		},
	})

	if resp.Code != 0 {
		t.Fatalf("expected code 0, got %d (%s)", resp.Code, resp.Msg)
	}

	got1 := mustLoadIcon(t, db, i1.ID)
	got2 := mustLoadIcon(t, db, i2.ID)
	got3 := mustLoadIcon(t, db, i3.ID)

	if got3.ItemIconGroupId != int(g1.ID) || got3.Sort != 1 {
		t.Errorf("icon3: got (group=%d, sort=%d), want (group=%d, sort=1)", got3.ItemIconGroupId, got3.Sort, g1.ID)
	}
	if got1.ItemIconGroupId != int(g1.ID) || got1.Sort != 2 {
		t.Errorf("icon1: got (group=%d, sort=%d), want (group=%d, sort=2)", got1.ItemIconGroupId, got1.Sort, g1.ID)
	}
	if got2.ItemIconGroupId != int(g1.ID) || got2.Sort != 3 {
		t.Errorf("icon2: got (group=%d, sort=%d), want (group=%d, sort=3)", got2.ItemIconGroupId, got2.Sort, g1.ID)
	}
}

func TestSaveLayout_CrossGroupMoveAndEmptySource(t *testing.T) {
	db := setupItemIconTestEnv(t)
	user := models.User{BaseModel: models.BaseModel{ID: 1}}

	g1 := mustCreateGroup(t, db, user.ID, "Source")
	g2 := mustCreateGroup(t, db, user.ID, "Target")
	i1 := mustCreateIcon(t, db, user.ID, int(g1.ID), "A", 1)
	i2 := mustCreateIcon(t, db, user.ID, int(g1.ID), "B", 2)
	i3 := mustCreateIcon(t, db, user.ID, int(g2.ID), "C", 1)

	// Step 1: Move i1 from g1 to g2 at sort=1, shifting i3 to sort=2 and i2 to sort=1 in g1.
	resp := execSaveLayoutRequest(t, user, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i2.ID, Sort: 1},
				},
			},
			{
				ItemIconGroupId: g2.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
					{Id: i3.ID, Sort: 2},
				},
			},
		},
	})
	if resp.Code != 0 {
		t.Fatalf("step 1: expected code 0, got %d (%s)", resp.Code, resp.Msg)
	}

	got1 := mustLoadIcon(t, db, i1.ID)
	got2 := mustLoadIcon(t, db, i2.ID)
	got3 := mustLoadIcon(t, db, i3.ID)
	if got1.ItemIconGroupId != int(g2.ID) || got1.Sort != 1 {
		t.Errorf("step 1 icon1: got (group=%d, sort=%d), want (group=%d, sort=1)", got1.ItemIconGroupId, got1.Sort, g2.ID)
	}
	if got2.ItemIconGroupId != int(g1.ID) || got2.Sort != 1 {
		t.Errorf("step 1 icon2: got (group=%d, sort=%d), want (group=%d, sort=1)", got2.ItemIconGroupId, got2.Sort, g1.ID)
	}
	if got3.ItemIconGroupId != int(g2.ID) || got3.Sort != 2 {
		t.Errorf("step 1 icon3: got (group=%d, sort=%d), want (group=%d, sort=2)", got3.ItemIconGroupId, got3.Sort, g2.ID)
	}

	// Step 2: Move the last icon (i2) out of g1 so g1 becomes empty.
	resp = execSaveLayoutRequest(t, user, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems:       []commonApiStructs.SortRequestItem{},
			},
			{
				ItemIconGroupId: g2.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
					{Id: i3.ID, Sort: 2},
					{Id: i2.ID, Sort: 3},
				},
			},
		},
	})
	if resp.Code != 0 {
		t.Fatalf("step 2: expected code 0, got %d (%s)", resp.Code, resp.Msg)
	}

	var remainingInG1 int64
	if err := db.Model(&models.ItemIcon{}).Where("user_id = ? AND item_icon_group_id = ?", user.ID, g1.ID).Count(&remainingInG1).Error; err != nil {
		t.Fatalf("failed to count g1 items: %v", err)
	}
	if remainingInG1 != 0 {
		t.Errorf("expected source group g1 to be empty, got %d items", remainingInG1)
	}

	got2After := mustLoadIcon(t, db, i2.ID)
	if got2After.ItemIconGroupId != int(g2.ID) || got2After.Sort != 3 {
		t.Errorf("step 2 icon2: got (group=%d, sort=%d), want (group=%d, sort=3)", got2After.ItemIconGroupId, got2After.Sort, g2.ID)
	}
}

func TestSaveLayout_RejectsForeignAndNonExistentGroupWithoutMutation(t *testing.T) {
	db := setupItemIconTestEnv(t)
	user1 := models.User{BaseModel: models.BaseModel{ID: 1}}
	user2 := models.User{BaseModel: models.BaseModel{ID: 2}}

	g1 := mustCreateGroup(t, db, user1.ID, "User1Group")
	foreignGroup := mustCreateGroup(t, db, user2.ID, "User2Group")
	i1 := mustCreateIcon(t, db, user1.ID, int(g1.ID), "A", 1)
	i2 := mustCreateIcon(t, db, user1.ID, int(g1.ID), "B", 2)

	// Case A: Target group belongs to another user.
	respForeign := execSaveLayoutRequest(t, user1, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i2.ID, Sort: 1},
				},
			},
			{
				ItemIconGroupId: foreignGroup.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
				},
			},
		},
	})
	if respForeign.Code == 0 {
		t.Fatalf("expected non-zero error code for foreign target group, got 0")
	}

	// Case B: Non-existent target group.
	respMissing := execSaveLayoutRequest(t, user1, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: 99999,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
				},
			},
		},
	})
	if respMissing.Code == 0 {
		t.Fatalf("expected non-zero error code for non-existent group, got 0")
	}

	// Case C: Zero group ID and empty groups list.
	respZero := execSaveLayoutRequest(t, user1, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: 0,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
				},
			},
		},
	})
	if respZero.Code == 0 {
		t.Fatalf("expected non-zero error code for groupId=0, got 0")
	}

	respEmpty := execSaveLayoutRequest(t, user1, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{},
	})
	if respEmpty.Code == 0 {
		t.Fatalf("expected non-zero error code for empty groups, got 0")
	}

	// Verify neither icon was mutated.
	got1 := mustLoadIcon(t, db, i1.ID)
	got2 := mustLoadIcon(t, db, i2.ID)
	if got1.ItemIconGroupId != int(g1.ID) || got1.Sort != 1 {
		t.Errorf("icon1 was unexpectedly mutated: got (group=%d, sort=%d), want (group=%d, sort=1)", got1.ItemIconGroupId, got1.Sort, g1.ID)
	}
	if got2.ItemIconGroupId != int(g1.ID) || got2.Sort != 2 {
		t.Errorf("icon2 was unexpectedly mutated: got (group=%d, sort=%d), want (group=%d, sort=2)", got2.ItemIconGroupId, got2.Sort, g1.ID)
	}
}

func TestSaveLayout_CannotModifyAnotherUsersIcon(t *testing.T) {
	db := setupItemIconTestEnv(t)
	user1 := models.User{BaseModel: models.BaseModel{ID: 1}}
	user2 := models.User{BaseModel: models.BaseModel{ID: 2}}

	g1 := mustCreateGroup(t, db, user1.ID, "User1Group")
	g2 := mustCreateGroup(t, db, user2.ID, "User2Group")
	user1Icon := mustCreateIcon(t, db, user1.ID, int(g1.ID), "U1Icon", 5)
	user2Icon := mustCreateIcon(t, db, user2.ID, int(g2.ID), "U2Icon", 7)

	// User 1 attempts to pull User 2's icon into User 1's own group.
	resp := execSaveLayoutRequest(t, user1, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: user2Icon.ID, Sort: 1},
					{Id: user1Icon.ID, Sort: 2},
				},
			},
		},
	})
	if resp.Code != 0 {
		t.Fatalf("expected code 0, got %d (%s)", resp.Code, resp.Msg)
	}

	// User 2's icon MUST remain untouched in User 2's group with its original sort.
	gotU2 := mustLoadIcon(t, db, user2Icon.ID)
	if gotU2.UserId != user2.ID || gotU2.ItemIconGroupId != int(g2.ID) || gotU2.Sort != 7 {
		t.Errorf("user2's icon was modified: got (user=%d, group=%d, sort=%d), want (user=%d, group=%d, sort=7)",
			gotU2.UserId, gotU2.ItemIconGroupId, gotU2.Sort, user2.ID, g2.ID)
	}

	// User 1's own icon should have updated normally.
	gotU1 := mustLoadIcon(t, db, user1Icon.ID)
	if gotU1.ItemIconGroupId != int(g1.ID) || gotU1.Sort != 2 {
		t.Errorf("user1's icon not updated as expected: got (group=%d, sort=%d), want (group=%d, sort=2)",
			gotU1.ItemIconGroupId, gotU1.Sort, g1.ID)
	}
}

func TestSaveLayout_RejectsDuplicateItemIdAcrossBatches(t *testing.T) {
	db := setupItemIconTestEnv(t)
	user := models.User{BaseModel: models.BaseModel{ID: 1}}

	g1 := mustCreateGroup(t, db, user.ID, "G1")
	g2 := mustCreateGroup(t, db, user.ID, "G2")
	i1 := mustCreateIcon(t, db, user.ID, int(g1.ID), "A", 1)
	i2 := mustCreateIcon(t, db, user.ID, int(g2.ID), "B", 1)

	resp := execSaveLayoutRequest(t, user, panelApiStructs.ItemIconSaveLayoutRequest{
		Groups: []panelApiStructs.ItemIconGroupLayoutBatch{
			{
				ItemIconGroupId: g1.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
				},
			},
			{
				ItemIconGroupId: g2.ID,
				SortItems: []commonApiStructs.SortRequestItem{
					{Id: i1.ID, Sort: 1},
					{Id: i2.ID, Sort: 2},
				},
			},
		},
	})
	if resp.Code == 0 {
		t.Fatalf("expected non-zero error code for duplicate item id across batches, got 0")
	}

	// Verify nothing was mutated.
	got1 := mustLoadIcon(t, db, i1.ID)
	got2 := mustLoadIcon(t, db, i2.ID)
	if got1.ItemIconGroupId != int(g1.ID) || got1.Sort != 1 {
		t.Errorf("icon1 mutated despite duplicate rejection: got (group=%d, sort=%d), want (group=%d, sort=1)", got1.ItemIconGroupId, got1.Sort, g1.ID)
	}
	if got2.ItemIconGroupId != int(g2.ID) || got2.Sort != 1 {
		t.Errorf("icon2 mutated despite duplicate rejection: got (group=%d, sort=%d), want (group=%d, sort=1)", got2.ItemIconGroupId, got2.Sort, g2.ID)
	}
}
