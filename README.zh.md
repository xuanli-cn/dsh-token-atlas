# dsh-token-atlas

DeepSeek Harness (DSH) 插件：给侧边栏里的**工作区（项目）**做一份完整的 Token 账本。
在工作区行上右键 →「Token 统计…」，像 Windows 右键文件夹 →「属性」一样看整个项目。

> 状态：实现中。README 会随功能落地同步更新。

## 看什么

- 会话数、轮次、步数、工具调用次数
- 累计 Token 与四桶拆分（未命中输入 / 输出 / 缓存读 / 缓存写）、缓存命中率
- 平均每对话 / 每轮 / 每步 Token
- 模型耗时、工具耗时
- 仅限当前工作区的对话 Token 排行
- 子代理会话单独一类

另外每个对话行尾有累计 Token 角标。

## 文档

- [调研：现有项目与 DSH 内部能力](docs/RESEARCH.md)
- [方案：架构、数据契约、界面与实现步骤](docs/PLAN.md)
- [插件详情](docs/DETAIL.md)
