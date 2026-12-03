# 调研：现有项目与 DSH 内部能力

调研对象：安装中的 DSH **0.2.2-rc.5**（`$DSH_INSTALL_DIR/package.json`，profile=web），
社区插件来自公开的插件索引与 npm 页面（2026-12）。

---

## 一、有没有现成的项目

**结论：有大量 Token 统计插件，但没有一个正好等于「工作区 → 右键 → 属性」。**
最接近的是 `dsh-workspace-hub`（它为了在工作区标题下显示总量，接管了整个侧边栏浏览区），
其余大多是全局看板、当前会话看板或右下角悬浮胶囊。

| 项目 | 统计范围 | 展示位置 | 是否按工作区 | 关键缺口（相对本需求） |
|---|---|---|---|---|
| [dsh-workspace-hub](https://socket.dev/npm/package/dsh-workspace-hub) | 全部工作区，含归档/费用/额度 | 侧边栏（**替换** `sidebar.workspaces` 整个浏览区）+ 总览面板 | ✅ 工作区标题下常驻总量、悬停明细卡、逐会话列表、按模型归因 | 它做的是「工作区分组管理 + 花费」；接管整个侧边栏，与 DSH 自带浏览器/其他改侧边栏的插件冲突风险高；没有「步数 / 工具调用次数」这两个指标 |
| [dsh-token-stats (huantian1223)](https://www.dshplugin.store/plugin/huantian1223/dsh-token-stats) | 全部账号历史 | 独立统计页 `/token-stats` + 会话标题栏角标 + 设置页 | ⚠️ 只有「按工作区」一张汇总排名 | 全局口径，不提供单个工作区的属性视图；自建 `usage.jsonl` 重放日志；无步数/工具调用 |
| [dsh-token-stats (caiyfa)](https://www.dshplugin.store/plugin/caiyfa/dsh-token-stats) | 全局、按模型/时间/会话 | 设置页仪表盘 | ❌ | 时间序列看板，不是项目账本 |
| [dsh-token-usage-sidebar](https://dsh.deepseek404.com/detail.php?id=y2zyyr%2Fdsh-token-usage-sidebar) | 全局（今天/昨天/累计） | 侧边栏摘要 + 设置页 | ❌ | 没有工作区维度 |
| [dsh-token-usage (orange-v-soda)](https://github.com/orange-v-soda/dsh-token-usage) | 全局每日、缓存比例 | 侧边栏 + 面板 | ❌ | 同上 |
| [dsh-client-ui-usage-hud](https://dsh.deepseek404.com/detail.php?id=bjpd6%2Fdsh-client-ui-usage-hud) | 账号余额/总用量 | 侧边栏底部 HUD | ❌ | 账号口径 |
| [dsh-token-bubble / dsh-token-meter](https://dshplugin.online/plugins/friade--dsh-token-bubble) | 全部工作区合计 | 右下角可拖动胶囊 | ❌ | 只有一个总数 |
| [dsh-model-usage](https://www.dshplugin.store/plugin/zj6511235/dsh-model-usage) | 当前会话 + 供应商余额 | 输入框下方 | ❌ | 当前会话 |
| [dsh-session-stats (chenkaining)](https://github.com/chenkaining/dsh-session-stats) | 当前会话 | 输入框 dock | ❌ | 当前会话 |
| [dsh-workspace-inspector](https://dshplugin.online/plugins/gight111--dsh-workspace-inspector) | 当前会话 Token + 文件树 | 右侧面板 | ❌ | 当前会话 |
| [dsh-usage-stats (Make0209)](https://github.com/Make0209/dsh-usage-stats) | 全局热力图 + 各工作区进度条 | 设置页 / 面板 | ⚠️ 只有 token 进度条 | 无步数/工具调用，无对话排行 |

### 空白点（本插件的定位）

1. **工作区级的「属性」交互**：右键工作区 → 一份完整的账目，而不是一张全局看板。
2. **步数与工具调用次数**：现有插件都只统计 Token；`sessionStats` 里现成的
   `turns / steps / toolMs` 几乎没人用。
3. **只读、就地呈现**：不接管 `sidebar.workspaces`，不重建侧边栏，避免与 DSH 自带
   浏览器和 `dsh-workspace-hub` 这类插件正面冲突。
4. **对话排行限定当前工作区**，并明确区分主对话与子代理（subagent）。

---

## 二、DSH 内部能力勘察

### 1. 侧边栏与工作区入口

- 侧边栏浏览区是 `sidebar.workspaces`（`kind: 'single'`），由 ui-workspace 的
  `WorkspaceBrowser` 占位 —— **插件不应注册到这里**，否则会替换整个浏览区
  （`dsh-client-ui-sidebar/src/client/contract/slots.ts:50-64`）。
- 工作区行已经注册了 `contextMenu` 目标族 `workspace`，自带「重命名 / 删除」两个动作：
  `ctx.contextMenus.register({ target: 'workspace', ... })`
  （`dsh-client-ui-workspace/src/client/index.ts:326-335`）。
  → 我们加一个 `order: 250` 的「Token 统计…」即可，和自带项并列。
- 会话行尾部有装饰槽 `sidebar.session.row.trailing`（`kind: 'list'`，inline，
  非交互，悬停时隐藏）——正好放每个对话的 Token 角标。
- 全屏浮层用 `shell.overlay`（`kind: 'list'`，整层 click-through，条目自行接管指针事件），
  适合渲染属性弹窗，不必替换任何既有 UI。

### 2. 数据从哪来（Host 侧）

| 指标 | 来源 | 说明 |
|---|---|---|
| 工作区 → 会话列表 | `ctx.workspaceRegistry.list()` → `Workspace[]`（`path / title / sessionIds`） | `dsh-workspace/src/index.ts:308` |
| 会话头、事件数、字节数、revision | `ctx.sessionPersistence.list()` → `SessionPersistenceSnapshot[]` | 含 `header.cwd / parentSession / origin / delegationDepth`，`revision` 可做增量缓存 |
| Token 四桶（累计） | `tokenUsage` 投影：`{ uncachedInput, output, cacheRead, cacheWrite }` | 属于 summary 键，冷会话可直接从投影缓存读 |
| 轮次 / 步数 / LLM 耗时 / 工具耗时 / TTFT | `sessionStats` 投影：`{ turns, steps, llmMs, toolMs, ttftMs, decodeMs, ... }` | `dsh-session-stats/src/types.ts`；标记为 `summary: false`，不进会话列表，但会写进投影缓存 |
| 标题 | `title` 投影 | 冷会话从投影缓存取 |
| 工具调用次数 | **没有现成投影** → 重放事件数 `tool/call` | 用 `ctx.sessionPersistence.open(id, 'read')` 读事件，按 revision 增量缓存 |
| 实时值 | 已挂载会话：`ctx.sessionProjections.snapshot(session, keys)`；冷会话：`ctx.sessionProjectionCache.cachedSnapshot(header, keys)` | 前者是实时折叠，后者是持久化检查点（可能落后一个写入节拍） |

实测（本机 profile）：26 个会话、20.2 MB 压缩日志、2837 个 step、3417 次 `tool/call`，
纯 zstd 解压 + 计数 **376 ms**；经 `sessionPersistence` 读事件会稍慢，但增量缓存后
常态只扫有变化的会话。

### 3. Host → Client 的通道

- `ctx.webServer.register({ kind: 'exact', path, resource })` 注册一个 Fetch 风格的
  JSON 路由（`dsh-host-webserver/src/index.ts:440-452`）。社区插件普遍用这条路。
- 也可以在客户端直接读 `useSessions()`：`SessionListState.projectionsBySession[id].values`
  与 `SessionSummary.projectionValues` 都带 summary 投影。`tokenUsage` 是 summary 键，
  所以**对话行角标可以纯客户端实现，零 Host 请求**。

### 4. UI 基建

- 字体/颜色一律用宿主主题 token（`--dsw-alias-*`）。
- 文案走客户端 locale：`ctx.locale.register(ns, { en, zh })`。
- 弹窗自己实现（`role="dialog"`、焦点圈定、Esc 关闭、遮罩），不 import 宿主 primitives 包。
- 打包：`package.json` 的 `dsh.client`（`platform: 'web'`）+ 由 esbuild 产出
  `dist/client.js`，格式与工作区里现有的 `dsh-ascii-ocean` 相同
  （`window.__ModuleLoader__.load({ id, factory })`）。

### 5. 与现有插件共存的约束

- 不改 profile 的 `package.json` / `cordis.patch.yml`，安装走 `plugin_manager install_bundle`。
- 不注册 `sidebar.workspaces`、`root`、`main` 的会话键，避免抢占。
- `sidebar.session.row.trailing` 的契约：非交互、不能绑定/保留 Session 对象，
  必须只按 `sessionId` 取数。
