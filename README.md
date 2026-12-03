# dsh-token-atlas

DeepSeek Harness (DSH) 插件：按**工作区（项目）**汇总整盘 Token 用量，像 Windows
右键文件夹 →「属性」一样，在侧边栏工作区上右键打开一份「工作区 Token 属性」，
包含累计/平均 Token、轮次、步数、工具调用次数，以及**仅限当前工作区**的对话 Token
排行榜。

> 状态：**方案阶段**。本目录当前只有调研与设计文档，没有可安装的实现。
>
> - [调研：现有项目与 DSH 内部能力](docs/RESEARCH.md)
> - [方案：架构、数据契约、界面与实现步骤](docs/PLAN.md)

## 一句话定位

DSH 自带、以及社区现有的插件都在回答「**我这个账号/今天用了多少 Token**」；
这个插件回答的是「**这个项目到底烧了多少、烧在哪个对话上、走完了多少步和多少次工具调用**」。

## 计划中的入口

- 侧边栏工作区行 **右键 →「Token 统计…」** → 属性弹窗（主入口）
- 侧边栏每个对话行尾的 **累计 Token 小角标**（常驻）
- 弹窗内：四桶构成 + 缓存命中率 + 轮/步/工具调用 + 耗时 + 对话排行榜 + 子代理单独一类

## English

`dsh-token-atlas` — a DSH plugin that reports whole-workspace token usage as a
right-click "Properties" dialog on a sidebar workspace, with per-conversation
token rankings limited to that workspace.
