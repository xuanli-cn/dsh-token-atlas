# dsh-token-atlas

DeepSeek Harness (DSH) 插件：给侧边栏里的**工作区（项目）**做一份完整的 Token 账本。
在工作区行上右键 →「Token 统计…」，像 Windows 右键文件夹 →「属性」一样看整个项目，
而且只统计这个工作区，不混入其它项目的对话。

> **完整中文文档：[docs/GUIDE.zh.md](docs/GUIDE.zh.md)** — 安装、每个数字的口径、配置、常见问题、限制。

## 你会看到

- 会话数、轮次、步数、工具调用次数
- 累计 Token 与四桶拆分（未命中输入 / 输出 / 缓存读 / 缓存写）、缓存命中率
- 平均每对话 / 每轮 / 每步 Token
- 模型耗时、工具耗时
- 一键「复制摘要」：把整份报告变成排版好的 Markdown（标题、表格、精确数字），方便贴进笔记、Issue 或聊天
- 仅限当前工作区的对话 Token 排行（可按 Token / 步数 / 工具调用排序）
- 子代理会话单独一类，同时计入合计

另外每个对话行尾有累计 Token 角标（小于 1000 不显示）。

## 安装

```sh
dsh plugin --profile web add link:/path/to/dsh-token-atlas
```

或在 **插件 → 添加插件** 里选这个目录。首次安装后重启一次 DSH 让 Host 模块加载，
再刷新页面即可看到侧边栏入口。

## 数据来源

工作区归属来自 workspace registry；Token 与步数来自 `tokenUsage`、`sessionStats`
会话投影（已挂载会话读实时值，冷会话读持久化投影缓存）；工具调用次数由
`sessionPersistence` 读取已提交的 `tool/call` 事件统计。插件不写会话数据、
不读消息正文、不发起任何网络请求。

## 文档

- [中文完整文档](docs/GUIDE.zh.md)：安装、口径、配置、FAQ、限制
- [插件详情](docs/DETAIL.md)：指标口径、限制、配置项（英文）
- [方案](docs/PLAN.md)：架构、数据契约、实现步骤
- [调研](docs/RESEARCH.md)：现有 DSH Token 插件对比与本插件定位
- [English README](README.md)

## 开发

```sh
node scripts/build.mjs                                # 改完 src/client/ 后重新生成 dist/client.js
node --test                                           # 先打包，再跑 node:test
node --check index.js && node --check dist/client.js  # 两半的语法检查
```

浏览器半边按职责拆在 `src/client/` 下，打包成唯一的 `dist/client.js`；
产物入库，所以安装这个包不需要构建。
