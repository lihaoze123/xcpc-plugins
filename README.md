# XCPC Workstation Official Plugins & Registry

Official offline tool plugins and community plugin registry (`index.json`) for [XCPC Workstation](https://github.com/lihaoze123/xcpc-workstation).

## Official Tool Plugins

All official tool plugins are built with `@xcpc-workstation/plugin-sdk` + Vite + TypeScript. Custom UI tools bundle into a single self-contained pure-Web `ui.html` rendered inside XCPC Workstation's sandboxed `<WebView>`, while headless tools run purely in the QuickJS sandbox (`index.js`):

- **`graph-editor`** — 图论与几何画板（pure-Web `ui.html` 交互画布 + `index.js` 后端，边表/父数组/邻接表/坐标双向联动、拖拽与多种布局、SVG/PNG 导出）
- **`math-bitwise`** — 数论与位运算工作台（pure-Web `ui.html` 交互界面 + `index.js` 后端，64 位按位翻转、质因数分解、gcd/exgcd、快速幂/模逆元、CRT、常用模数速查）
- **`complexity-mem`** — 复杂度与内存估算（无头表单工具，时间复杂度运算量安全边界与多维数组精确 MiB 估算）
- **`string-lab`** — 字符串算法调试器（无头表单工具，KMP 前缀函数、Z 函数、Manacher 回文半径、后缀数组 SA / LCP）

## Official Info & Board Plugins

Official `info_source` plugins (`capabilities = ["info_source"]`) built in this repository:

- **`rankland-index`** — RankLand 开源榜单合集（`algoux/srk-collection`，`.srk.json`）目录索引插件（`[[board_sources]]`，按源的树给出 `group` / `short_title` 分层；仅按需在线拉取 `cdn.jsdelivr.net`，`raw.githubusercontent.com` 兜底，不内置任何 AGPL-3.0 榜单数据文件）。XCPCIO 榜单不再由本插件提供，仍可在「管理源」中直接添加 XCPCIO 兼容地址或本地导入

## Indexed Standalone Plugins (`registry.toml`)

Third-party / standalone-repository plugins are maintained and released in their own repositories and indexed here via [`registry.toml`](./registry.toml) (locked by Release URL + SHA-256, verified by CI):

- **`luogu`** ([`xcpc-plugin-luogu`](https://github.com/lihaoze123/xcpc-plugin-luogu)) — 洛谷（Luogu）OJ 数据源（公开过题列表、Elo Rating、近期比赛与单题导入，无需登录，遵循洛谷协议，支持原生 8 档难度）
- **`nowcoder`** ([`xcpc-plugin-nowcoder`](https://github.com/lihaoze123/xcpc-plugin-nowcoder)) — 牛客竞赛（NowCoder）OJ 数据源（提交记录、ACM Rating、公开比赛与题面导入，支持网页登录与 6 档 Rating 色标）
- **`qoj`** ([`xcpc-plugin-qoj`](https://github.com/lihaoze123/xcpc-plugin-qoj)) — QOJ（`qoj.ac`）OJ 数据源（提交记录、近期比赛与题面元数据，支持网页登录、无 Cookie 优雅降级与原生 0–10 难度档位）
- **`codesnap`** ([`xcpc-plugin-codesnap`](https://github.com/lihaoze123/xcpc-plugin-codesnap)) — CodeSnap 风格代码截图工具
- **`profile-card`** ([`xcpc-plugin-profile-card`](https://github.com/lihaoze123/xcpc-plugin-profile-card)) — 段位色选手名片生成工具
- **`cpret-search`** ([`xcpc-plugin-cpret-search`](https://github.com/lihaoze123/xcpc-plugin-cpret-search)) — CPRet 编程竞赛题面语义查重与原题对比工作台（支持工作区联动与无头 CLI 检索）
- **`xcpc-link`** ([`xcpc-plugin-xcpc-link`](https://github.com/lihaoze123/xcpc-plugin-xcpc-link)) — XCPC.link 赛季赛程、角色分层资源导航与竞赛动态（`info_source`）
- **`acmer-info`** ([`xcpc-plugin-acmer-info`](https://github.com/lihaoze123/xcpc-plugin-acmer-info)) — ACMer.info 近期赛程、赛站群组表、常用入口与赛事资讯（`info_source`）
- **`official-notices`** ([`xcpc-plugin-official-notices`](https://github.com/lihaoze123/xcpc-plugin-official-notices)) — ICPC 亚洲东区与 CCPC 官方赛务公告（`info_source`）
- **`junjie-updates`** ([`xcpc-plugin-junjie-updates`](https://github.com/lihaoze123/xcpc-plugin-junjie-updates)) — 俊杰老师更新辣：B 站账号更新追踪（`info_source`）
- **`oi-wiki`** ([`xcpc-plugin-oi-wiki`](https://github.com/lihaoze123/xcpc-plugin-oi-wiki)) — OI Wiki 中文算法竞赛离线百科（`knowledge_pack`，CC BY-SA 4.0 + SATA）
- **`cp-algorithms`** ([`xcpc-plugin-cp-algorithms`](https://github.com/lihaoze123/xcpc-plugin-cp-algorithms)) — CP-Algorithms (e-maxx) 英文算法竞赛离线百科（`knowledge_pack`，CC BY-SA 4.0）
- **`xcpc-beginner-guide`** ([`xcpc-plugin-xcpc-beginner-guide`](https://github.com/lihaoze123/xcpc-plugin-xcpc-beginner-guide)) — 【打破信息差】XCPC 萌新入门指南离线手册（`knowledge_pack`）

## Official Template Plugins

Pure Typst typesetting template plugins (`capabilities = ["template"]`, zero JS, no trust prompt required):

- **`editorial-slides`** — Beamer Warsaw 风格题解演示文稿模板（`plugin:editorial-slides/warsaw`，基于 Touying 0.8 + `pinit` + `mannot` + `CeTZ`，支持分步动画、讲义模式与公式/代码锚点标注）

## Declarative Training Packs & Info / Knowledge Plugins

- XCPC Workstation `v0.8.0+` (`@xcpc-workstation/plugin-sdk` `v0.4.0+`) supports pure declarative training pack plugins (`capabilities = ["training_pack"]`, zero JS, no trust prompt required) for custom algorithm skill tree presets/overlays, problem sheets, and achievement packs (`xcpc plugin init <dir> --kind training-pack`).
- XCPC Workstation `v0.9.0+` (`@xcpc-workstation/plugin-sdk` `v0.5.0+`) adds `info_source` plugins (navigation, feeds, and standings with `group` / `short_title`; `index.json` carries host-derived `provides`: `nav` / `feed` / `board`) and declarative `knowledge_pack` plugins (offline algorithm wikis, zero JS, no trust prompt required).
- XCPC Workstation `v0.12.0` keeps SDK `v0.5.0`. Personal workspaces can list extensions in `.xcpc/profile.toml` and prompt users to install missing plugins on another machine. The [SDK archive](https://github.com/lihaoze123/xcpc-plugins/releases/download/official-latest/xcpc-plugin-sdk.tgz) includes the TypeScript declarations and manifest schema.

## Local Build & Packaging

```bash
npm install
npm run typecheck
# Build all official plugins, run `xcpc plugin check` & `xcpc plugin pack`, and emit `dist-repo/index.json`
XCPC_BIN=/path/to/xcpc BASE_URL=http://127.0.0.1:8787 npm run build
```

## Submitting a Community Plugin

1. Develop and test your plugin in your own repository — see the full [Plugin Development Guide](https://github.com/lihaoze123/xcpc-workstation/blob/main/docs/plugin-development.md).
2. Build and package a release `.zip` with `xcpc plugin pack dist` and upload it to an HTTPS GitHub Release.
3. Open a PR adding your plugin's metadata, `download_url`, and `sha256` to [`registry.toml`](./registry.toml).
4. CI automatically downloads the archive, verifies its SHA-256 digest, and runs `xcpc plugin check` before publishing to `index.json`.
