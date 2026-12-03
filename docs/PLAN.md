# 方案：dsh-token-atlas

> 定位：DSH 侧边栏里「工作区级」的 Token 账本。右键工作区 →「Token 统计…」，
> 像 Windows 右键文件夹 →「属性」一样看整个项目的账。

## 实施状态（v0.1，2026-12）

本方案已按第 9 节落地，实际实现与设计的两处偏差：

1. **客户端按职责拆分、单产物打包**：`src/client/` 按
   entry/plugin/dialog/badge/icons/format/locale/store/styles 拆分，
   esbuild 打包成唯一的 `dist/client.js`；产物入库，安装无需构建。
2. **`tokenUsage` 的 wire 值是扁平四桶**：投影存的是 `{ totals, last }`，
   但下发给客户端的是 `state.totals`。聚合层两种形状都接受，客户端读扁平值。
3. 工具调用计数改为经 `sessionPersistence` 读事件（不自己解 zstd），
   对会话格式版本更稳；持久缓存落在 `$DSH_HOME/token-atlas/toolcalls.json`。

已验证：32 个 `node:test` 用例通过；Host 路由在本机真实 profile 上返回 200；
客户端 bundle 已确认被组合进 `__DSH_BOOT__` 并由 `/plugins/??…` 正常下发。
另外用一份隔离的 `DSH_HOME` 副本启动了一个临时实例（另一个端口，不动正在用的数据），
在真实会话日志上跑出 29.2M tokens / 248 步 / 307 次工具调用 / 99.4% 缓存命中，
并验证了 404 / includeArchived / 405 / 跨站 403 与 `toolcalls.json` 落盘。
未验证：用户浏览器里的最终视觉——正在运行的实例仍是安装时的旧 Host 模块，
需要重启 `dsh web` 并刷新页面。

## 0. 命名

- 包名 / 插件 id：`dsh-token-atlas`（npm 上未占用）
- 中文标题：**工作区 Token 统计**；英文标题：**Workspace token atlas**
- 备选：`dsh-token-ledger`（更「账本」）、`dsh-workspace-token-atlas`（更直白）
- 之所以不叫 `dsh-token-stats`：社区已有同名插件，且我们的口径是「按工作区」，不是「全局」。

## 1. 目标与非目标

**目标（v0.1）**

1. 侧边栏工作区行右键 → 出现「Token 统计…」，点开一个属性弹窗。
2. 弹窗只统计**当前工作区**的会话，不含其它工作区。
3. 顶部关键数字：会话数、轮次（turns）、步数（steps）、工具调用次数。
4. Token：累计总量 + 四桶拆分（未命中输入 / 输出 / 缓存读 / 缓存写）+ 缓存命中率。
5. 平均：平均每次对话 Token、平均每步 Token（附平均每轮）。
6. 耗时：LLM 耗时、工具耗时（`sessionStats` 现成数据）。
7. 单对话 Token 排行：按总 Token 降序，带占比条、轮/步/工具调用、最后活动时间。
8. 子代理（subagent）**单独列一类**：主对话小计、子代理小计、合计三者都显示；
   排行榜标注子代理来源，不与主对话混排。
9. 侧边栏每个对话行尾常驻累计 Token 角标（纯客户端，来自会话列表投影）。

**非目标（明确不做）**

- 不接管 `sidebar.workspaces`，不重排/分组工作区（那是 `dsh-workspace-hub` 的领域）。
- 不做费用估算（要维护单价表，容易过期）——留到后续版本。
- 不做 CSV 导出（v0.1 不做，接口会预留）。
- 不做账号余额、跨工作区全局看板（已有大量插件）。
- 不写会话日志、不改任何 DSH 数据；纯只读。

## 2. 架构

```
┌────────────────────────── Browser (dist/client.js) ──────────────────────────┐
│  src/client/entry.js        window.__ModuleLoader__.load({ id, factory })    │
│    ├─ contextMenu          workspace 目标族 →「Token 统计…」                 │
│    ├─ sidebar.session.row.trailing   对话行尾 Token 角标（useSessions 取数） │
│    └─ shell.overlay        <TokenAtlasDialog />（自绘 modal + 遮罩 + Esc）   │
│                               │ fetch('/token-atlas/api/workspace?...')       │
└───────────────────────────────┼──────────────────────────────────────────────┘
                                │ 同源 JSON
┌───────────────────────────────▼────────────── Host (index.js) ───────────────┐
│  inject: ['workspaceRegistry','sessionPersistence','sessionProjections',      │
│           'sessionProjectionCache'] + 可选 ['webServer']                      │
│                                                                              │
│  workspaceRegistry.list() ──► 工作区 path/title/sessionIds                    │
│  sessionPersistence.list() ─► header + revision + eventCount + sizeBytes      │
│  sessionProjections.snapshot(session, keys)        // 已挂载会话，实时         │
│  sessionProjectionCache.cachedSnapshot(header, keys) // 冷会话，持久检查点     │
│  sessionPersistence.open(id,'read') ─► 数 'tool/call'（按 revision 增量缓存）  │
│                                                                              │
│  GET /token-atlas/api/workspace?workspaceId=…  ─► 聚合 JSON                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

**为什么需要 Host 半边**：客户端会话列表只带 summary 投影（含 `tokenUsage`，
不含 `sessionStats`/`turnOutline`）。步数和工具调用次数只能由 Host 读投影/日志后聚合。
角标是唯一能纯客户端完成的部分。

## 3. 目录结构

```
dsh-token-atlas/
├── package.json              # dsh.bundle.patch + dsh.client(platform: web) + exports
├── cordis.patch.yml          # 插入 host 插件行
├── index.js                  # Host：路由 + 聚合（薄入口，逻辑在 src/host/）
├── dist/client.js            # 唯一的浏览器产物（esbuild 生成，入库）
├── src/
│   ├── client/               # 浏览器半边，按职责拆分
│   │   ├── entry.js          # loader 注册；唯一碰 window 的文件
│   │   ├── plugin.js         # inject/apply：三个槽位 + locale + 样式
│   │   ├── dialog.js         # 属性弹窗与报表主体
│   │   ├── badge.js          # 会话行尾角标
│   │   ├── icons.js          # 内联图标
│   │   ├── format.js         # 数字/时长/百分比格式化
│   │   ├── locale.js         # en/zh 字典
│   │   ├── store.js          # 弹窗开关状态
│   │   └── styles.js         # 整份样式表
│   └── host/
│       ├── aggregate.js      # 纯函数：快照 + 计数 → 工作区账本
│       ├── report.js         # 读工作区/会话/投影，组装报告
│       ├── route.js          # 同源 JSON 路由 + 资源处理器
│       └── toolcalls.js      # 重放事件数 'tool/call'，按 revision 增量
├── scripts/build.mjs         # esbuild → dist/client.js
├── test/                     # node:test：聚合/计数/路由/客户端/产物
├── locale/{en,zh}.json       # meta.title / meta.description / meta.detail
├── docs/{DETAIL.md,RESEARCH.md,PLAN.md,preview.svg}
└── icon.svg
```

Host 与 Client 各自独立打包：`index.js` 直接是 ESM，Node 直接跑；客户端走 esbuild。
`format.js` 被两边引用，构建时分别内联，避免 Host 依赖浏览器代码。

## 4. 数据契约

`GET /token-atlas/api/workspace?workspaceId=<id>&includeArchived=0|1`

响应（`Cache-Control: no-store`）：

```jsonc
{
  "workspace": { "id": "...", "title": "default-workspace", "path": "/home/xuan/..." },
  "generatedAt": 1796053015528,
  "pending": false,          // true = 工具调用次数还在后台统计，客户端稍后重试
  "main": {
    "sessions": 3, "turns": 41, "steps": 312, "toolCalls": 455,
    "tokens": { "uncachedInputTokens": 1200000, "outputTokens": 300000,
                "cacheReadTokens": 22000000, "cacheWriteTokens": 0, "totalTokens": 23500000 },
    "cacheHitRate": 0.947,   // cacheRead / (uncachedInput + cacheRead + cacheWrite)
    "llmMs": 3600000, "toolMs": 2400000,
    "avgTokensPerSession": 7833333, "avgTokensPerTurn": 573170, "avgTokensPerStep": 75320,
    "firstActivityAt": 1796052967569, "lastActivityAt": 1796053015528
  },
  "subagents": { /* 同结构；无子代理时 sessions=0、数值全 0 */ },
  "total": { /* 同结构，等于 main + subagents */ },
  "conversations": [
    { "sessionId": "...", "title": "qBittorrent 崩溃排查与修复",
      "isSubagent": false, "parentSessionId": null,
      "turns": 13, "steps": 99, "toolCalls": 130,
      "tokens": { "...": 0, "totalTokens": 13162149 },
      "share": 0.62,          // 占本工作区 tokens.total 的比例
      "updatedAt": 1796053015528, "running": false }
  ],
  "subagentConversations": [ /* 同上，isSubagent: true，parentSessionId 有值 */ ],
  "warnings": []              // 例如某会话缓存缺失、格式不兼容
}
```

约定：

- `total = main + subagents`，前端把三者都显示出来，不做隐式合并。
- `share` 由 Host 计算，前端只画条。
- `pending` 时 `toolCalls` 为 `null`，前端显示「统计中…」并 3 秒后重试；Token/步数不等待。
- 存档会话默认不计入（`includeArchived=0`），弹窗提供开关。
- 单个会话投影缺失时跳过并写入 `warnings`，绝不因为一个坏会话返回 500。

## 5. 界面

### 5.1 弹窗（主入口）

```
┌─ 工作区 Token 统计 ──────────────────────────────────────────── ✕ ┐
│  default-workspace            ⟳ 实时  ☐ 含已归档                 │
│  /home/xuan/文档/deepseek-harness/default-workspace      ⧉ 复制路径│
│                                                                    │
│  会话 3   轮次 41   步数 312   工具调用 455   耗时 1h 40m          │
│                                                                    │
│  累计 Token  23.5M                        缓存命中率 94.7%        │
│  [输入 5.1%][输出 1.3%][缓存读 93.6%]        （四桶构成条）        │
│  未命中输入 1,200,000 · 输出 300,000 · 缓存读 22,000,000 · 缓存写 0│
│                                                                    │
│  平均  每对话 7.8M · 每轮 573.2K · 每步 75.3K                      │
│  子代理  12 会话 · 2.1M（占 8.9%）                                 │
│  ─────────────────────────────────────────────────────────────    │
│  单对话排行（仅本工作区）                         [按 Token ▾]     │
│  1  qBittorrent 崩溃排查与修复   13.2M  ████████████████ 62%      │
│     13 轮 · 99 步 · 130 调用 · 12 分钟前                          │
│  2  Hyprland 配置调整             5.9M  ███████ 28%               │
│  …                                                                │
│  ─────────────────────────────────────────────────────────────    │
│  子代理（单独统计）                                               │
│  ├ explorer · 来自「Hyprland 配置调整」  1.2M · 8 轮 · 60 步      │
│  └ reviewer · 来自「…」                  0.9M · …                 │
└────────────────────────────────────────────────────────────────────┘
```

- 宽度 `min(720px, 92vw)`，最大高度 `84vh`，内容区滚动，头部与口径行固定。
- 打开时先渲染骨架（Token/步数通常 <30ms 就有），工具调用列显示「统计中…」。
- 打开期间每 3 秒刷新一次；页面隐藏时暂停（`document.visibilityState`）。
- Esc / 点遮罩 / ✕ 关闭；关闭后焦点还给触发的工作区行。
- 数字点击可切「简写 / 精确」两种格式（`23.5M` ⇄ `23,512,345`）。

### 5.2 对话行尾角标

- 槽位：`sidebar.session.row.trailing`，非交互 `span`，`font-variant-numeric: tabular-nums`。
- 数据：`useSessions(s => s.projectionsBySession[sessionId]?.values.tokenUsage)`，
  扁平四桶直接求和；**不发任何 Host 请求**。
- 显示 `1.2M`；`title` 提示精确值「输入 / 输出 / 缓存读 / 缓存写」。
- 该槽位在悬停时会被宿主隐藏，属预期行为，不额外做交互。
- 阈值：小于 1000 不显示，避免空白会话堆噪音。

### 5.3 右键菜单项

在 `workspace` 目标族注册 `order: 250`（自带重命名 100、删除 300 之间）：

```js
ctx.contextMenus.register({
  id: 'workspace.token-atlas', target: 'workspace', order: 250,
  resolve: ({ workspaceId, displayTitle }) => [{
    id: 'open', label: t('menu.open'), icon: { key: 'token-atlas' },
    run: () => openDialog({ workspaceId, displayTitle }),
  }],
})
```

## 6. 聚合口径（写进 DETAIL.md，避免日后口径漂移）

| 指标 | 口径 |
|---|---|
| 会话数 | `workspaceRegistry` 中该工作区 `sessionIds` 里、投影可读的会话数 |
| 轮次 | `sessionStats.turns` 求和（有至少一个闭合 step 的 turn） |
| 步数 | `sessionStats.steps` 求和（闭合的 `step/end`，含完成/失败/取消） |
| 工具调用 | 事件流中 `tool/call` 计数（含失败/被拒绝的调用；`tool/result` 未必存在） |
| 累计 Token | `uncachedInput + output + cacheRead + cacheWrite` |
| 缓存命中率 | `cacheRead / (uncachedInput + cacheRead + cacheWrite)`，分母为 0 时显示 — |
| 平均每对话 | `total.tokens.total / 会话数` |
| 平均每步 | `total.tokens.total / 步数` |
| LLM 耗时 / 工具耗时 | `sessionStats.llmMs` / `toolMs` 求和，前端格式化为 `1h 40m` |
| 子代理归属 | `header.origin === 'subagent'` 或 `header.parentSession` 链可回溯到本工作区主会话 |
| 实时性 | 已挂载会话走 `sessionProjections.snapshot()`（实时）；冷会话走投影缓存（最多落后一个检查点节拍） |

## 7. 性能与缓存

- **工具调用计数**：进程内 `Map<sessionId, { revision, toolCalls }>`；
  revision 相同直接复用。跨重启用 `$DSH_HOME/token-atlas/toolcalls.json` 持久化，
  以 `(eventCount, sizeBytes)` 作为水位判断是否可复用（revision 不可跨实例比较）。
- **冷启动首扫**：本机 26 会话约 0.4–2 s。首次打开弹窗时若未扫完，先返回 Token/步数，
  `pending: true`，后台继续；客户端 3 秒轮询。
- **并发**：读会话日志用 2–3 个并发句柄，避免一次打开 100 个 handle。
- **响应 memo**：同一工作区 2 秒内重复请求直接返回上次结果（仍标 `generatedAt`）。
- **超时**：单会话读取 5 秒超时，超时记入 `warnings` 并跳过，不阻塞整次响应。

## 8. 安全与边界

- 路由只接受 `GET`；拒绝跨站（校验 `Sec-Fetch-Site` / `Origin`，缺失时按同源处理）。
- 不读取会话消息正文——只读投影数值与事件类型；标题用的是 DSH 自己投影的标题。
- 不写入任何会话数据；插件自己的缓存只存「会话 id → 工具调用数」和字节水位。
- 不发送任何网络请求。

## 9. 实现步骤（建议顺序）

1. **脚手架**：package.json / patch / icon / locale / build 脚本，`index.js` 空 apply，
   先能安装、能在 Plugins 里看到条目。
2. **Host 聚合内核**（先纯函数 + 单测）：输入 fake snapshot/projection，输出契约 JSON。
3. **Host 路由**：`/token-atlas/api/workspace`，先用真实 profile 手工 `curl` 验证数字。
4. **工具调用计数 + 缓存**：接入 `sessionPersistence.open('read')`，做增量与持久化。
5. **客户端弹窗**：先静态渲染契约数据，再接 fetch/轮询。
6. **右键菜单 + 角标**：菜单项打开弹窗；角标走 `useSessions`。
7. **locale 文案（en + zh）与空状态/错误态**。
8. **安装验证**：`plugin_manager install_bundle` → 刷新页面 → 右键工作区 → 核对数字。
9. **文档与预览图**：DETAIL.md、preview.svg。

## 10. 风险与降级

| 风险 | 影响 | 降级 |
|---|---|---|
| profile 里没有 `session-stats` / `token-meter` 投影 | 步数/Token 缺失 | 注入时用 `ctx.inject` 可选依赖；缺失的项显示 `—` 并在 `warnings` 说明 |
| Session 事件格式升级，`tool/call` 改名 | 工具调用数归零 | 计数逻辑隔离在 `toolcalls.js`，单测覆盖；同时识别 `tool/call` 的别名并告警 |
| 投影缓存落后（冷会话最多一个写入节拍） | 数字略旧 | 弹窗显示「数据截至 hh:mm:ss」；对已挂载会话总是读实时快照 |
| 大工作区（数百会话）首扫慢 | 首开等待 | 分片返回 `pending`，后台扫描；持久缓存 |
| 与 `dsh-workspace-hub` 同时安装 | 它替换 `sidebar.workspaces`，我们的右键菜单仍在（contextMenus 是独立族） | 我们只加菜单与浮层，不抢侧边栏主体；冲突面最小 |
| Electron/Desktop profile 无 `webServer` | 路由注册失败 | `ctx.inject(['webServer'])`，缺失时插件不激活并日志说明 |

## 11. 验证清单

- [ ] 安装后 Plugins 里出现 `dsh-token-atlas`，en/zh 标题、描述、图标正确。
- [ ] 右键工作区出现「Token 统计…」，点击打开弹窗，Esc/遮罩可关。
- [ ] 弹窗里的累计 Token 与当前会话输入框下方自带读数的**同会话**部分可对上。
- [ ] 排行榜只含当前工作区会话；切到另一个工作区，数字随之改变。
- [ ] 子代理会话出现在「子代理」区，且 `合计 = 主对话 + 子代理`。
- [ ] 工具调用列先显示「统计中…」，几秒后填上且不再闪烁。
- [ ] 对话行尾角标显示对应会话累计值；空会话不显示。
- [ ] 页面隐藏时不轮询；关闭弹窗后无残留定时器（卸载干净）。
- [ ] 只读验证：`find ~/.dsh/sessions -newer` 无新增写入。

## 12. 需要你拍板 / 可后续再定

1. **角标阈值**：<1000 不显示，是否改成「始终显示」或「小于 1K 显示精确值」？
2. **弹窗默认口径**：默认「含已归档 = 否」，是否要默认含？
3. **要不动手了**：确认后我按第 9 节开始写，先交付能安装的 v0.1。
