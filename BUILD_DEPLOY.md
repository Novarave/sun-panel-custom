# Sun-Panel Spatial Liquid OS 定制版 — 源码与构建指南

基于 [hslr-s/sun-panel](https://github.com/hslr-s/sun-panel) 深度定制的前后端完整源码，保留全部原版功能与自定义配置，新增并打磨了以下核心特性：

> [!IMPORTANT]
> ## 升级更新必看（确保真正用上新版前端）
>
> 如果你此前部署过旧版容器或旧版静态资源，直接重启可能仍停留在旧镜像或浏览器缓存中。请严格按你的部署方式执行以下更新步骤：
>
> ### 1. Docker 部署更新
> 仓库的 `docker-compose.yml` 已配置 `build: .` 与本地镜像名 `sun-panel-custom:local`，**不再拉取官方旧镜像 `hslr/sun-panel:latest`**。每次拉取/覆盖最新源码后，在项目根目录执行：
> ```bash
> docker compose build --no-cache && docker compose up -d --force-recreate
> ```
>
> ### 2. 裸机 / 二进制部署更新
> 在项目根目录重新打包前端并覆盖 `service/web`，随后重启 `sun-panel` 二进制进程：
> ```bash
> pnpm install
> pnpm run type-check
> pnpm run build-only
> rm -rf service/web && cp -r dist service/web
> ```
> 若后端源码同步更新，请进入 `service/` 重新编译（注意显式指定 `main.go`）并重启进程：
> ```bash
> cd service
> CGO_ENABLED=1 go build -ldflags="-s -w" -o sun-panel main.go
> # 随后重启你的 sun-panel 进程（例如 systemctl restart sun-panel）
> ```
>
> ### 3. 浏览器硬刷新
> - Windows / Linux：按 **`Ctrl + Shift + R`**
> - macOS：按 **`Cmd + Shift + R`**
> - 若曾将面板安装为 PWA，建议在开发者工具 `Application -> Storage` 中清除旧缓存后再硬刷新一次。
>
> ### 4. 一眼辨别是否已更新到最新版
> 刷新打开首页后，直接观察顶部搜索区与右侧外观面板：
> - **首页搜索框左侧**应显示 **百度 / Bing / Google 彩色品牌图标下拉按钮**（点击即可切换搜索引擎或管理自定义引擎，搜索框下方保持清爽简洁无多余按钮）；
> - 打开右侧 **「外观与工作台 → 质感微调」**，应能看到 **「图标大小（`36px ~ 88px`）」** 实时调节滑块。
>
> 若看不到上述彩色引擎图标或图标大小滑块，说明当前仍在访问旧镜像、旧 `service/web` 或浏览器旧缓存，请按步骤 1–3 重新构建并硬刷新。

---

## 主要定制功能清单

### 前端（Vue 3 + Vite + Naive UI + Tailwind CSS）
- **纯净互联网首页搜索框 + 自定义引擎 + 可一键关闭的本地联想**：`src/components/deskModule/HeroSearch/index.vue`、`src/hooks/useSearchEngines.ts`、`src/components/deskModule/SearchBox/SearchBoxSetting.vue`
  - 默认即纯净互联网直搜体验（中文默认百度，英文默认 Google），输入任意关键词按 `Enter` 直接发起全网搜索，绝不误拦截或过滤首页卡片；
  - 点击搜索框左侧彩色引擎下拉按钮即可切换 **百度 / Bing / Google / GitHub** 或自定义搜索引擎（已自动与云端历史默认项去重），支持快捷键 `/` 聚焦、`Tab` 轮切、快捷前缀切换（如 `g ` / `b ` / `bi ` / `gh `）以及带端口裸域名直达识别（如 `nas.lan:5000`）；
  - 支持在设置中自由新增/编辑/删除自定义搜索引擎；
  - 引擎菜单内提供 **「同时联想站内本地应用」** 一键开关，且外观检查器内同步提供 **「搜索框同时联想本地应用」** 开关（默认关闭，保持纯净互联网搜索；按需开启后可在下拉中同步联想站内卡片）。
- **左键长按跨组自由拖拽排序**：`src/views/home/index.vue`、`src/hooks/useFreeIconDrag.ts`
  - 任意导航卡片支持左键长按平滑进入跨组拖拽排序并持久化布局；短按与常规慢点均丝滑直达目标链接，不误触、不吞点击。
- **分组托盘自由拖动换位与缩放调节大小**：`src/views/home/index.vue`、`src/hooks/useGroupTrayLayout.ts`、`src/components/common/ThemeQuickPicker/index.vue`
  - 按住分组托盘标题栏拖拽即可自由调换分组顺序并自动保存，与托盘内卡片长按跨组拖拽互不冲突；
  - 拖拽托盘右侧、底部或右下角缩放手柄可自由调节 `6~24` 列宽与高度，双击手柄或点击还原按钮即可一键复原默认自动布局（外观检查器底部「恢复默认」同步重置）。
- **8 张内置 4K 超清风景壁纸 + 极简苹果外观检查器 + 图标大小实时调节**：`src/styles/themes.css`、`src/utils/themes/index.ts`、`src/hooks/useTheme.ts`、`src/components/common/ThemeQuickPicker/index.vue`
  - 内置 **8 张 4K WebP 实景风景壁纸**（挪威翡翠湖、晨雾雪林、挪威蓝调峡湾、琥珀晨雾湖、露易丝冰川湖、沙斯塔雪山湖、冰岛极光之夜、星河山湖）与多套氛围渐变背景；
  - 右侧极简 Apple 风格外观检查器，支持 4 套毛玻璃材质主题（`液态毛玻璃` [冰晶 / 奶霜 / 曜影]、`深邃曜石`、`极简白瓷`、`流光暖砂`）、图标墙 / 极密 / 微卡 / 标准切换，以及 **图标大小（`36px ~ 88px` 全模式实时缩放）**、模糊深度、透明度、画布宽度、圆角、暗度蒙版实时微调。
- **Apple Bento 24 列精密工作台 & 首屏「云端实时概览」**：`src/views/home/index.vue`、`src/components/deskModule/BentoCockpit/index.vue`
  - 3 组 Apple Watch 风格 SVG 光学进度环（VPS 在线 / 集群 CPU / 集群内存）+ 实时吞吐 + 443/HTTPS 微脉搏条。
- **macOS 底部悬浮液态毛玻璃 Dock 栏**：`src/components/deskModule/FloatingDock/index.vue`、`src/hooks/useDockPins.ts`
  - 鱼眼波浪放大动效、8px 安全悬停间距 + 任意卡片右键「固定到底部 Dock / 移除」。
- **Spotlight 全局命令搜索 (`⌘K` / `Ctrl+K`)**：`src/components/deskModule/CommandSearch/index.vue`
  - 随时随地快捷键唤起，支持站内入口检索与 `Enter` / `⌘↵` 快速网页直搜。
- **书签 HTML 一键导入器**：`src/components/common/BookmarkImporter/index.vue`、`src/utils/bookmarkImport/`
- **VPS 探针监控小组件**：`src/components/deskModule/ProbeMonitor/index.vue`、`src/api/probe/`
- **服务与 443 端口 / SSL 证书监测小组件**：`src/components/deskModule/ServiceHealth/index.vue`、`src/api/serviceMonitor/`

### 后端（Go 1.21+ / 推荐 Go 1.22 / Gin / GORM / SQLite）
- **多探针统一适配代理**：`service/lib/probe/`、`service/api/api_v1/probe/`、`service/biz/probe.go`、`service/models/probeSource.go`、`service/router/probe/`
  - 原生支持 Komari、ServerStatus（cppla / Rust）、哪吒探针 v0/v1、自动识别与演示数据。
- **HTTP / HTTPS / TCP 443 端口与 SSL 证书有效期轮询引擎**：`service/lib/serviceCheck/`、`service/api/api_v1/serviceMonitor/`、`service/biz/serviceMonitor.go`、`service/models/serviceMonitor.go`、`service/router/serviceMonitor/`
- **增强型站点 Favicon 抓取（含 Google S2 / DuckDuckGo 兜底）**：`service/api/api_v1/panel/itemIcon.go`

---

## 本地开发运行

### 1. 启动后端（Go 1.21+，需开启 CGO 以编译 SQLite）
> **注意**：请务必显式指定 `main.go`，**不可使用 `go run .`**（因 `service/` 目录下同时存在独立的 `docker.go` 与 `main.go`，均声明 `package main`，传 `.` 会触发重定义报错）。
```bash
cd service
go mod download
CGO_ENABLED=1 go run main.go
# 默认监听 http://127.0.0.1:3002
```

### 2. 启动前端（Node.js 22+ / pnpm）
```bash
pnpm install
pnpm dev
```

---

## 生产构建与部署

### 1. 构建前端静态资源
```bash
pnpm install
pnpm run type-check
pnpm run build-only
rm -rf service/web && cp -r dist service/web
```

### 2. 编译后端二进制
> **注意**：编译命令必须显式指定 `main.go`，**不可使用 `.`**，以免与同目录的 `docker.go` 发生 `main redeclared` 冲突。
```bash
cd service

# 本机架构（x86_64 或 ARM64）
CGO_ENABLED=1 go build -ldflags="-s -w" -o sun-panel main.go

# 若在 Alpine 3.19+ (musl 1.2.4+) 环境编译遇到 sqlite3 LFS64 报错，请附加 CGO_CFLAGS：
CGO_ENABLED=1 CGO_CFLAGS="-D_LARGEFILE64_SOURCE" \
  go build -ldflags="-s -w" -o sun-panel main.go

# 在 x86_64 Linux 上交叉编译 ARM64（甲骨文 ARM 机器适用，需安装 gcc-aarch64-linux-gnu）
CGO_ENABLED=1 GOOS=linux GOARCH=arm64 CC=aarch64-linux-gnu-gcc \
  go build -ldflags="-s -w" -o sun-panel-arm64 main.go
```

### 3. Docker 一键构建与启动
项目根目录已包含多阶段 `Dockerfile`（Node 22 Alpine + Go 1.22 Alpine 3.19 + Alpine 3.19）与指向本地构建的 `docker-compose.yml`：
```bash
# 首次构建并后台启动
docker compose up -d --build

# 后续拉取新源码后强制无缓存重建并重启容器
docker compose build --no-cache && docker compose up -d --force-recreate
```
访问 `http://<你的服务器IP>:3002`，默认初始管理员账号请参考原版 Sun-Panel 文档（或在登录页初始化）。

