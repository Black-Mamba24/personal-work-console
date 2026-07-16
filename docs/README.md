# 文档迭代索引

本目录采用 change-first 组织方式：每次迭代以 `changes/<四位编号>-<slug>/` 为独立边界，保存本次增量 PRD，以及该次产生的 spec、plan 和 review。Change 0001–0003 保留历史全量 PRD 快照；从 Change 0004 起不再复制全量 PRD。

PRD 用于表达产品需求，不直接指导 Codex 编写代码。“增量”只表示不重复未变化的历史需求；对本 change 发生变化的产品逻辑，PRD 仍必须完整写清为什么改、改什么、业务流程、状态分支、边界条件、非目标和产品验收标准。每个 change 的已批准 spec 才是该次代码实施的指导文档，并且必须忠实承接 PRD，独立写清可实施的系统行为、技术边界、数据、迁移、错误处理与验证要求。

## 迭代索引

1. [Change 0001：MVP](changes/0001-mvp/README.md)
   - 父迭代：无
   - 状态：已实现；历史原生手动验收结果以该 change 的 review 为准
2. [Change 0002：MVP 原生可靠性修复](changes/0002-native-reliability-hardening/README.md)
   - 父迭代：`0001-mvp`
   - 状态：已实现；自动化、Rust、Tauri `.app` 构建和启动已通过，真实剪贴板、通知与睡眠/退出等交互仍受辅助访问限制
3. [Change 0003：文档迭代结构](changes/0003-document-iteration-structure/README.md)
   - 父迭代：`0002-native-reliability-hardening`
   - 状态：迁移完成；验收结果见[文档迭代目录验收记录](changes/0003-document-iteration-structure/superpowers/reviews/document-iteration-acceptance.md)
4. [Change 0004：工作台体验与品牌更新](changes/0004-workbench-experience-and-brand-refresh/README.md)
   - 父迭代：`0003-document-iteration-structure`
   - 状态：已实现；2026-07-12 用户验收通过，证据见[验收记录](changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md)
5. [Change 0005：AI资讯插件与 README 更新](changes/0005-ai-news-plugin-and-readme-refresh/README.md)
   - 父迭代：`0004-workbench-experience-and-brand-refresh`
   - 状态：已实现；2026-07-14 用户验收通过，证据见[验收记录](changes/0005-ai-news-plugin-and-readme-refresh/superpowers/reviews/ai-news-plugin-and-readme-refresh-acceptance.md)
6. [Change 0006：迭代收口自动化](changes/0006-iteration-closeout-automation/README.md)
   - 父迭代：`0005-ai-news-plugin-and-readme-refresh`
   - 状态：已实现；2026-07-15 用户验收通过，证据见[验收记录](changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md)
7. [Change 0007：GitHub趋势插件](changes/0007-github-trending-plugin/README.md)
   - 父迭代：`0006-iteration-closeout-automation`
   - 状态：已实现；2026-07-17 用户验收通过，证据见[验收记录](changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md)

## 当前产品需求参考

Change 0003 是最后一份全量产品需求基线：

- [完整产品 PRD 快照](changes/0003-document-iteration-structure/prd/mvp-prd.md)
- [健康提醒插件需求](changes/0003-document-iteration-structure/prd/plugins/health-reminder.md)
- [JSON 工具插件需求](changes/0003-document-iteration-structure/prd/plugins/json-tools.md)
- [二维码生成器插件需求](changes/0003-document-iteration-structure/prd/plugins/qr-code-generator.md)
- [文档迭代治理 PRD](changes/0003-document-iteration-structure/prd/document-iteration-prd.md)

Change 0004 已形成相对该基线的[已确认增量产品需求](changes/0004-workbench-experience-and-brand-refresh/prd/iteration-prd.md)，并已在 2026-07-12 完成用户验收；其[实施 spec](changes/0004-workbench-experience-and-brand-refresh/superpowers/specs/workbench-experience-and-brand-refresh.md)作为 Change 0005 的父迭代参考。

Change 0005 已形成相对父迭代的[增量产品需求](changes/0005-ai-news-plugin-and-readme-refresh/prd/iteration-prd.md)、[已批准技术规格](changes/0005-ai-news-plugin-and-readme-refresh/superpowers/specs/ai-news-plugin-and-readme-refresh.md)、[实施计划](changes/0005-ai-news-plugin-and-readme-refresh/superpowers/plans/ai-news-plugin-and-readme-refresh.md)与[验收记录](changes/0005-ai-news-plugin-and-readme-refresh/superpowers/reviews/ai-news-plugin-and-readme-refresh-acceptance.md)，并已于 2026-07-14 完成用户验收。后续产品或实现变更必须分配新的 Change ID，不得回写本 change 的需求与规格。

Change 0006 已形成相对父迭代的[已确认增量产品需求](changes/0006-iteration-closeout-automation/prd/iteration-prd.md)、[已批准技术规格](changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md)、[已执行实施计划](changes/0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md)与[验收记录](changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md)，并于 2026-07-15 完成用户验收与真实收口。

Change 0007 已形成相对父迭代的[已确认增量产品需求](changes/0007-github-trending-plugin/prd/iteration-prd.md)、[已批准技术规格](changes/0007-github-trending-plugin/superpowers/specs/github-trending-plugin.md)、[已执行实施计划](changes/0007-github-trending-plugin/superpowers/plans/github-trending-plugin.md)和[验收记录](changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md)。自动化、构建、真实 GitHub 传输、DeepSeek 中文结果与桌面实机检查均已通过，并于 2026-07-17 完成用户验收。后续产品或实现变更必须分配新的 Change ID，不得回写本 change 的需求与规格。

根目录不保存第二份 PRD 或 spec 正文。理解产品背景时读取最近的全量基线及其后的增量 PRD；实施代码时只使用当前 change 已批准的 spec，不从 PRD 链自行推断实现。

## 创建下一 change 的 SDD 流程

1. 分配下一个四位 Change ID，创建新的 change 目录，不复制上一 change 的 `prd/`。
2. 在新 change 中编写增量 PRD，只记录相对父迭代新增、修改或废止的产品需求；对本次变化必须完整定义用户问题、修改原因、产品行为、业务流程、状态分支、边界条件、非目标和产品验收标准。
3. 在同一 change 的 `superpowers/specs/` 创建或更新 spec。spec 是 Codex 实施该 change 的唯一指导文档，必须忠实承接 PRD，独立定义可实施的系统行为、技术边界、数据、迁移、错误处理、验收标准和验证计划，并完成歧义、矛盾和范围蔓延审查；spec 不得自行补造尚未确认的产品逻辑。
4. 使用 Superpowers `writing-plans` 在同一 change 的 `superpowers/plans/` 生成实施计划。
5. 使用 Superpowers 执行工作流实施；多任务工作优先使用 Subagent-Driven Development。
6. 在同一 change 的 `superpowers/reviews/` 记录 fresh verification、人工验收和剩余风险。
7. 收口时根据真实验收结果同步当前 change 的 `README.md` 状态、本文档的迭代索引与当前需求参考链路，以及根 `AGENTS.md` 的当前增量 PRD 和已批准 spec 路由；任一项未同步，不得将 change 标记为完成或声称交付完成。

历史 change 的 PRD 不得回写。产品需求发生变化或需要勘误时，通过新 change 的增量 PRD 记录；历史全量基线与后续增量共同构成产品需求参考链路。
