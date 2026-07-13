# Change 0005：AI资讯插件与 README 更新

- Change ID：`0005-ai-news-plugin-and-readme-refresh`
- 父迭代：[Change 0004：工作台体验与品牌更新](../0004-workbench-experience-and-brand-refresh/README.md)
- 状态：已实现；2026-07-14 用户验收通过
- 类型：产品文档、内置插件、远程公开资讯读取

## 目标

在不改动既有三个插件行为的前提下，为花生桌面增加一个内置 `AI资讯` 插件，并重写根 README，让新开发者可以理解本地启动方式和当前支持的插件能力。

## 当前范围

- 重写根 `README.md`，介绍本地启动、测试、构建方式，以及当前目录结构。
- 在 README 中列出当前支持插件及其功能：健康提醒、JSON 工具、二维码生成器、AI资讯。
- 新增 `AI资讯` 内置插件。
- `AI资讯` 包含 `每日资讯` 和 `热点资讯` 两个 Tab。
- `每日资讯` 读取 AIHot 精选条目，按北京时间展示今天和昨天的资讯。
- `热点资讯` 读取最近 7 个北京时间自然日的 AIHot 精选资讯，按 `score` 倒序展示前 10 条。
- 插件已添加到工作台时，软件启动刷新一次，并每 5 分钟自动刷新；插件处于可添加状态时不刷新。
- 用户可以手动点击刷新。
- AIHot 数据只保存在运行期内存，不写入本地持久化状态。

## 当前已确认决策

- `AI资讯` 是内置插件，不是插件市场、远程插件包或账号能力。
- 每日资讯使用 `GET /api/public/items?mode=selected`，不使用 `/daily` 日报接口。
- 每日资讯的“今天/昨天”按 `Asia/Shanghai` 日期边界判断。
- 当天和昨天全部每日资讯中，按 `score` 取 TOP2，标题加粗展示；不再使用“收藏数”字段。
- 2026-07-13 校验时，`GET /api/public/hot-topics` 返回空结果，因此热点资讯不再依赖该端点。
- 热点资讯通过 `GET /api/public/items?mode=selected` 串行读取最近 7 个北京时间自然日的全部分页，再按 `score` 倒序取前 10 条。
- `每日资讯` 与 `热点资讯` 使用和二维码插件“生成/解码”一致的一体式分段控件。
- 手动刷新按钮只显示刷新图标，并保留 `刷新AI资讯` 的可访问名称。
- 标题跳转默认打开 AIHot 站内 `permalink`。
- 原始来源只展示为出处，不额外提供原文跳转按钮。
- 应用退出后不刷新资讯，这是正常边界。
- 本次不得修改健康提醒、JSON 工具、二维码生成器的组件逻辑。

## 文档状态

本 change 只记录相对父迭代的增量产品需求，不复制历史全量 PRD：

- [Change 0005 增量产品需求](prd/iteration-prd.md)

当前 SDD 产物：

- [AI资讯插件与 README 更新技术规格](superpowers/specs/ai-news-plugin-and-readme-refresh.md)
- [AI资讯插件与 README 更新实施计划](superpowers/plans/ai-news-plugin-and-readme-refresh.md)
- [AI资讯插件与 README 更新验收记录](superpowers/reviews/ai-news-plugin-and-readme-refresh-acceptance.md)

技术规格已实施完成；用户于 2026-07-14 确认全部验收通过，并批准提交、合入 `main` 和推送。
