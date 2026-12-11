# Sun-Panel · Spatial Liquid OS 定制版

> 基于 [hslr-s/sun-panel](https://github.com/hslr-s/sun-panel)（v1.7.0-beta）深度定制的前后端完整源码。
> 遵循 MIT License，原项目版权归 © 2023 红烧猎人 所有，本仓库定制部分同样以 MIT 发布。

## 基于原版的更新说明

原版已经具备图标墙、分组、多用户、Docker 容器卡片等核心能力。本仓库在其上做了「外观 + 可观测性」两层扩展，**不改动原有数据结构与接口语义**，原版的老配置与 `database.db` 可直接沿用。

### 前端（Vue 3 + Vite + Naive UI + Tailwind）

- **4 套毛玻璃材质主题 + 实时调节引擎**：液态毛玻璃（冰晶通透 / 奶霜浓雾 / 曜影深砂）、深邃曜石、极简白瓷、流光暖砂；模糊深度、透明度、圆角、暗度蒙版实时生效。
- **Apple Bento 24 列工作台 + 首屏「云端实时概览」**：3 组 Apple Watch 风格 SVG 光学进度环（VPS 在线 / 集群 CPU / 集群内存）、实时吞吐、443/HTTPS 微脉搏条。
- **macOS 底部悬浮 Dock**：鱼眼波浪放大动效，任意卡片右键「固定到底部 Dock」。
- **Spotlight 全局命令搜索**：`⌘K` / `/` 唤起；搜索框左侧为引擎彩色图标下拉（百度 / Bing / Google / GitHub + 自定义引擎），支持 `g` / `b` / `bi` / `gh` 前缀与带端口裸域名直达。
- **分组托盘自由排布**：按住标题栏拖拽换位并自动保存（与卡片长按跨组拖拽互不冲突），右侧 / 底部 / 右下角手柄可调 `6~24` 列宽与高度，双击手柄一键复原。
- **图标大小实时调节**：`36px ~ 88px` 滑块，外观检查器内即时预览。
- **书签 HTML 一键导入器**：支持 Chrome / Edge / Firefox 导出的书签文件。
- **8 张内置 4K WebP 实景壁纸**与多套氛围渐变背景。

### 后端（Go 1.21+ / Gin / GORM / SQLite）

- **多探针统一适配代理**：原生支持 Komari、ServerStatus（cppla / Rust）、哪吒探针 v0 / v1，自动识别并带演示数据兜底。
- **服务健康监测**：HTTP / HTTPS / TCP 443 端口与 SSL 证书有效期轮询引擎。
- **Favicon 抓取增强**：站点图标抓取增加 Google S2 / DuckDuckGo 兜底。

## 构建

常规构建（与原版一致，容器内完成前端与后端编译）：

```bash
docker build -t sun-panel .
docker run -d --name sun-panel -p 3002:3002 sun-panel
```

在 Apple Silicon 上交叉构建 `linux/amd64` 镜像（前端跑在宿主架构原生，避免 QEMU 下 vite 过慢）：

```bash
docker buildx build --platform linux/amd64 -f Dockerfile.amd64 -t sun-panel:amd64 --load .
```

启动后访问 `http://<host>:3002`，默认管理员账号见原版文档；数据目录挂载到 `/app/conf`。

## 许可

[MIT](./LICENSE)。本项目为社区定制版本，非原项目官方发布；原项目请访问 [hslr-s/sun-panel](https://github.com/hslr-s/sun-panel)。

---

<details>
<summary>原版 README（保留）</summary>


发布程序的流程说明：
修改 `assets\version` 版本号。



```sh
# 提交代码，打标签
git tag v1.3.2-beta24-02-02

# 推送到 pro 远程库
git push pro --tag

# 编译
# 有新标签docker版本会自动在 github action 编译



# 二进制版本，需要将代码推到主库，并且在虚拟机中找到项目目录和编译的镜像，并拉取标签，启动容器并进去拉取代码

# 虚拟机编译
git pull --tag

# 注意切换到分支要编译的分支
chmod +x ./build && ./build -r

# 编译成功后下载各种二进制文件上传到github

```


[[ 简体中文 ]](https://doc.sun-panel.top/zh_cn/) |
[[ English ]](https://doc.sun-panel.top/)

<div align=center>

<img src="./doc/images/logo.png" width="100" height="100" />

# Sun-Panel

[![Github](https://img.shields.io/badge/Github-123456?logo=github&labelColor=242424)](https://github.com/hslr-s/sun-panel)
[![Gitee](https://img.shields.io/badge/Gitee-123456?logo=gitee&labelColor=c71d23)](https://gitee.com/hslr/sun-panel)
[![docker](https://img.shields.io/badge/docker-123456?logo=docker&logoColor=fff&labelColor=1c7aed)](https://hub.docker.com/r/hslr/sun-panel) 
[![Bilibili](https://img.shields.io/badge/Bilibili-123456?logo=bilibili&logoColor=fff&labelColor=fb7299)](https://space.bilibili.com/27407696/channel/collectiondetail?sid=2023810)
[![YouTube](https://img.shields.io/badge/YouTube-123456?logo=youtube&labelColor=ff0000)](https://www.youtube.com/channel/UCKwbFmKU25R602z6P2fgPYg)
<br>
[![GitHub Release](https://img.shields.io/github/v/release/hslr-s/sun-panel?include_prereleases&color=4fb3bb)](https://github.com/hslr-s/sun-panel/releases)
[![GitHub User's stars](https://img.shields.io/github/stars/hslr-s%2Fsun-panel?style=flat&logo=github)](https://github.com/hslr-s/sun-panel)
[![github downloads](https://img.shields.io/github/downloads/hslr-s/sun-panel/total.svg?logo=github)](https://github.com/hslr-s/sun-panel/releases)
[![docker pulls](https://img.shields.io/docker/pulls/hslr/sun-panel.svg?logo=docker)](https://hub.docker.com/r/hslr/sun-panel)

[[ 中文文档 ]](https://sun-panel-doc.enianteam.com/zh_cn) |
[[ Document ]](https://sun-panel-doc.enianteam.com) |
[[ Demo ]](http://sunpaneldemo.enianteam.com) 

A server, NAS navigation panel, Homepage, Browser homepage.
<br>
一个服务器、NAS导航面板、Homepage、浏览器首页。

</div>


![](./doc/images/main-dark.png)

> [!IMPORTANT]
> In order to maintain the livelihood, the author added some [`PRO`] (https://pro.sun-panel.top) function, so the project temporarily entered a closed source state.; At present, the latest version of the open source is `v1.3.0`, [Please see the latest version of closed source](https://github.com/hslr-s/sun-panel/releases).; When the modular technology is developed, the separation of the PRO and the programs will be opened again, and the closed source will have no effect on ordinary users.; Let's look forward to open source again, and at the same time, we are welcome to supervise and review the security of the program.
> 
> 作者为了维持生计，增加了一些 [`PRO`](https://pro.sun-panel.top) 功能，所以项目暂时进入闭源状态。目前开源最新版本为`v1.3.0`，[闭源最新版本请查看](https://github.com/hslr-s/sun-panel/releases)。待开发出模块化技术，然后对PRO和主程序进行分离会再次开源，闭源对普通用户没有任何影响。我们一起期待再次开源吧，同时也欢迎各位大佬对程序的安全性进行监督和审查。

## 😎 Features

- 🍉 Clean interface, powerful functionality, low resource consumption
- 🍊 Easy to use, visual operation, zero-code usage
- 🍠 One-click switch between internal and external network modes
- 🍵 Supports Docker deployment (compatible with Arm systems)
- 🎪 Supports multi-account isolation
- 🎏 Supports viewing system status
- 🫙 Supports custom JS, CSS
- 🍻 Simple usage without the need to connect to an external database
- 🍾 Rich icon styles for free combination, supports [Iconify icon library](https://icon-sets.iconify.design/)
- 🚁 Supports opening small windows in the webpage (some third-party websites may block this feature)

## 🖼️ Preview Screenshots

**Various styles, freely combined**

![](./doc/images/icon-small-new.png)
![](./doc/images/transparent-info.png)
![](./doc/images/transparent-small.png)
![](./doc/images/solid-color-info.png)
![](./doc/images/full-color-small.jpg)

**Built-in small windows**

![](./doc/images/window-ssh.png)
![](./doc/images/window-xunlei.png)



## 🐳 Deployment tutorial
[Deployment Tutorial](https://sun-panel-doc.enianteam.com/usage/quick_deploy.html)

## 🍵 Donate

> Open-source development is not easy. If you feel that my project has helped you, you are welcome to [donate](./doc/donate.md) or buy me a cup of tea☕ (please leave your nickname or name in the note if possible). Your support is my motivation, thank you.


<a href="https://www.paypal.me/hslrs">
<img height="60" src="./doc/images/donate/paypal.png" target="_blank"></img> 
</a>


|   |   |
| ------------ | ------------ |
| <img height="300" src="./doc/images/donate/weixin.png"/> |  <img height="300" src="./doc/images/donate/alipay.png" /> |

## 🏖️ Communication group & community

Author：**[红烧猎人](https://blog.enianteam.com/u/sun/content/11)**

[Github Discussions](https://github.com/hslr-s/sun-panel/discussions)

QQ交流群，进不去可以点上方连接联系作者

<img src="./doc/images/qq_group_qr2.png"  height="350" />

## ❤️ Thanks

- [Roc](https://github.com/RocCheng)
- [jackloves111](https://github.com/jackloves111)
- [Rock.L](https://github.com/gitlyp)


---

[![Star History Chart](https://api.star-history.com/svg?repos=hslr-s/sun-panel&type=Date)](https://star-history.com/#hslr-s/sun-panel&Date)


</details>
