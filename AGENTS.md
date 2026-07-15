# AGENTS.md

## 最高优先级研发标准

本节是本仓库所有代码开发的最高优先级提示词。如果它和后续章节冲突，以本节为准。

代码开发必须遵循第一性原理和卡帕西式工程纪律：

- 从真实用户问题和已批准 spec 出发。PRD 用于参考产品意图与范围，不作为代码实施指令。
- 当需求存在歧义、隐含取舍或多种合理解释时，先说明假设，再开始实现。
- 优先选择最小且结构正确的改动。代码少不等于正确，改动还必须保护产品方向和后续实现路径。
- 保持手术刀式修改。每一行变更都应能追溯到用户请求、已批准 spec，或本次改动直接引起的必要清理。
- 避免投机式架构。只有当抽象能立刻消除真实复杂度，或能保护已经明确需要的边界时，才允许引入抽象。
- 编码前必须定义可验证的成功标准。功能或修复只有通过这些标准后才算完成。

代码工作必须采用规格驱动开发（SDD）：

- 禁止凭感觉写代码（vibe coding）。不能直接根据模糊想法、聊天讨论或视觉原型开始实现。
- 开始新迭代前，必须先分配下一个四位 Change ID，并创建 `docs/changes/<change-id>/`。
- 从 Change 0004 起，不再复制上一 change 的完整 `prd/`；每个 change 只编写相对父迭代的增量 PRD。
- PRD 是产品参考文档，不直接指导 Codex 编写代码；但对本 change 发生变化的产品逻辑必须完整、自洽，写清用户问题、为什么改、改什么、业务流程、状态分支、边界条件、非目标和产品验收标准。
- “增量 PRD”只表示不重复未变化的历史需求，不得以“见历史 PRD”或“由 spec 决定”为由省略本次变化所需的完整产品逻辑。
- 历史 change 的 PRD 不得回写；产品需求变更或勘误必须通过新 change 的增量 PRD 记录。
- change 收口时，必须同步当前 change 的 `README.md`、`docs/README.md` 中的迭代索引与需求参考链路，以及本文件“文件路由”中的当前增量 PRD 和已批准 spec 路径；任一项未同步，不得将 change 标记为完成或声称交付完成。
- 开发代码前，必须使用 Superpowers 工作流产出或更新 spec 文件。
- spec 默认保存到 `docs/changes/<change-id>/superpowers/specs/`，除非用户明确指定当前 change 内更具体的项目路径。
- spec、plan 和 review 必须分别归档到当前 change 的 `superpowers/specs/`、`superpowers/plans/` 和 `superpowers/reviews/`，不得复制历史 SDD 产物冒充本次产物。
- spec 是 Codex 实施当前 change 的唯一指导文档，必须忠实承接已确认的增量 PRD，并独立定义可实施的系统行为、技术边界、数据/持久化影响、迁移、错误处理、验收标准和验证计划，不能要求实施者自行从多份 PRD 推断行为。
- spec 不得替代 PRD 发明产品逻辑；如果业务流程、状态分支或边界条件尚未在 PRD 中明确，先完成产品澄清，再编写或批准 spec。
- 如果 PRD 与 spec 存在冲突，必须先澄清并修正文档，不得自行选择其一继续编码。
- 只有当相关 spec 已存在，并完成歧义、矛盾、范围蔓延审查后，才能开始代码开发。
- spec 被接受后，使用 Superpowers 的规划/执行工作流推进实现。多步骤代码工作优先使用 `superpowers:writing-plans`，再按任务逐步执行。
- 如果一个看似紧急的小改动试图绕过该流程，先停下来：要么补一个最小 spec，要么明确说明这是 docs-only / non-code 变更。

交付任何代码变更前，必须进行对抗性审查：

- 主动尝试证明当前改动是错的。
- 检查改动是否破坏已有行为、路由、持久化、插件隔离，或原型/核心代码隔离。
- 检查实现是否相对需求过度复杂。
- 检查 PRD 或插件文档中的边界场景是否已处理，或已明确排除在范围外。
- 运行相关测试、构建、lint 或有针对性的手动验证。如果无法验证，必须说明原因和剩余风险。
- 审查和验证通过前，不允许声称代码已经完成。

## 文档与注释语言规范

- 本仓库所有文档默认使用中文，包括 PRD、spec、计划、插件说明、架构说明、README 和验收标准。
- 代码注释默认使用中文。只有当英文是协议字段、API 名称、专有名词、命令、错误原文或更利于精确表达时，才保留英文。
- 翻译英文资料时要做到信、达、雅：准确保留原意，表达自然顺畅，并符合本项目语境。
- 不要为了中文化而硬翻专有名词。`macOS`、`MVP`、`PRD`、`Superpowers`、`clipboard:write`、JSON 字段名等可以保留原文。
- 不要在翻译过程中扩大、缩小或扭曲原有含义。若原文有歧义，先指出歧义，再补充明确表述。

## 产品出发点

AI 提升了个人工作的速度，也让注意力更容易被切碎。一个知识工作者可能把任务放在笔记里，把会议放在日历里，把决策散落在聊天中，把链接留在浏览器，把代码工作放在 IDE，把提醒交给另一个工具。真正的问题不是工具不够，而是工作主线被拆散在太多地方。

Personal Work Console 要给用户一个本地优先的个人工作台，让最重要的工作模块可以被集中摆放、自由调整和持续使用，从而减少频繁切换上下文。

这个产品服务于追求实际效率的人：更少窗口、更清晰的优先级、更低的配置成本，以及不过度设计的平台复杂度。

## 产品定义

Personal Work Console 是一个本地优先的桌面客户端，核心形态是可配置的插件化个人工作台。

产品提供：

- 一个统一的个人工作台，而不是固定分区的仪表盘。
- 基于网格的布局能力，插件模块可以移动和调整尺寸。
- 插件库，用户可以把可用插件添加到工作台，也可以从工作台移除。
- 工作台布局和插件配置的本地持久化。
- macOS 通知等桌面级能力。
- 面向未来的插件包、模型配置、密钥管理和本地工具集成路径。

MVP 聚焦工作台外壳和三个内置插件：

- 健康提醒
- JSON 工具
- 二维码生成器

MVP 不需要 AI API Key，因为三个 MVP 插件都不调用大模型。

## 产品边界

不要把 MVP 做成通用 SaaS 仪表盘、团队协作套件，或 IM、文档、日历、IDE 的替代品。

不要让正式工作台依赖浏览器原型。原型代码只能作为参考材料。

除非未来 PRD 明确加入，否则不要引入 AI、账号系统、云同步、插件市场或跨设备同步。

## 文件路由

理解产品背景时先阅读需求参考；修改产品行为前必须阅读当前 change 已批准的 spec。

- `docs/README.md`：change-first 迭代索引、当前需求参考链路和创建下一 change 的流程。
- `docs/changes/0003-document-iteration-structure/prd/mvp-prd.md`：最后一份全量产品需求基线，仅作产品背景参考。
- `docs/changes/0003-document-iteration-structure/prd/plugins/health-reminder.md`：当前健康提醒插件需求。
- `docs/changes/0003-document-iteration-structure/prd/plugins/json-tools.md`：当前 JSON 工具插件需求。
- `docs/changes/0003-document-iteration-structure/prd/plugins/qr-code-generator.md`：当前二维码生成器插件需求。
- `docs/changes/0001-mvp/superpowers/specs/mvp-technical-design.md`：MVP 技术方案、工程边界和验收映射。
- `docs/changes/0001-mvp/superpowers/specs/mvp-ui-interaction-design.md`：MVP 界面与交互设计。
- `docs/changes/0001-mvp/superpowers/plans/mvp-implementation.md`：MVP 实现任务拆解。
- `docs/changes/0002-native-reliability-hardening/superpowers/specs/mvp-native-reliability-hardening.md`：原生可靠性技术规格。
- `docs/changes/0002-native-reliability-hardening/superpowers/plans/mvp-native-reliability-hardening.md`：原生可靠性实施计划。
- `docs/changes/0002-native-reliability-hardening/superpowers/reviews/mvp-native-reliability-hardening-acceptance.md`：原生可靠性验收记录与剩余风险。
- `docs/changes/0003-document-iteration-structure/prd/document-iteration-prd.md`：文档迭代治理 PRD。
- `docs/changes/0003-document-iteration-structure/superpowers/specs/document-iteration-structure.md`：文档迭代目录技术规格。
- `docs/changes/0003-document-iteration-structure/superpowers/plans/document-iteration-migration.md`：文档迭代目录迁移实施计划。
- `docs/changes/0004-workbench-experience-and-brand-refresh/prd/iteration-prd.md`：Change 0004 已确认的增量产品需求，仅作产品参考，不能替代已批准 spec。
- `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/specs/workbench-experience-and-brand-refresh.md`：Change 0004 已批准的单一实施 spec。
- `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/plans/workbench-experience-and-brand-refresh.md`：Change 0004 单一分阶段实施计划与执行记录；历史任务不得重做。
- `docs/changes/0004-workbench-experience-and-brand-refresh/superpowers/reviews/workbench-experience-and-brand-refresh-acceptance.md`：Change 0004 验收记录；该 change 已于 2026-07-12 用户验收通过。
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/prd/iteration-prd.md`：Change 0005 已确认的增量产品需求，仅作产品参考，不能替代已批准 spec。
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/superpowers/specs/ai-news-plugin-and-readme-refresh.md`：Change 0005 已批准技术规格。
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/superpowers/plans/ai-news-plugin-and-readme-refresh.md`：Change 0005 单一分阶段实施计划与执行记录；历史任务不得重做。
- `docs/changes/0005-ai-news-plugin-and-readme-refresh/superpowers/reviews/ai-news-plugin-and-readme-refresh-acceptance.md`：Change 0005 验收记录；该 change 已于 2026-07-14 用户验收通过。
- `docs/changes/0006-iteration-closeout-automation/prd/iteration-prd.md`：Change 0006 已确认的增量产品需求，仅作产品参考，不能替代已批准 spec。
- `docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md`：Change 0006 已批准技术规格。
- `docs/changes/0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md`：Change 0006 实施计划；按任务逐步执行，历史任务不得重做。
- `docs/changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md`：Change 0006 验收记录；该 change 已于 2026-07-15 用户验收通过。
- `docs/changes/0007-github-trending-plugin/prd/iteration-prd.md`：Change 0007 已确认的增量产品需求，仅作产品参考，不能替代已批准 spec。
- `docs/changes/0007-github-trending-plugin/superpowers/specs/github-trending-plugin.md`：Change 0007 已批准技术规格，是本 change 的唯一代码实施指导文档。
- `docs/changes/0007-github-trending-plugin/superpowers/plans/github-trending-plugin.md`：Change 0007 已执行实施计划；历史任务不得重做。
- `docs/changes/0007-github-trending-plugin/superpowers/reviews/github-trending-plugin-acceptance.md`：Change 0007 实现验证记录；自动化、构建和真实 GitHub 页面抽样已通过，当前待用户验收。
- `apps/`：未来的产品应用，桌面客户端应放在这里。
- `packages/`：共享核心包，如插件协议、运行时、存储层、通知桥接和共享 UI 原语。
- `prototypes/`：Demo 和视觉原型。正式代码不得从该目录导入。

## 迭代收口自动化

当用户明确表达当前整个迭代已验收通过、已完成、已经 OK，或可以合并 `main` 并推送时，必须在当前迭代 feature worktree 中直接运行：

```bash
scripts/close-iteration.sh
```

该语句本身就是执行授权，不再二次确认。脚本失败时，报告失败阶段、关键输出和人工处理建议。

以下语义不得触发脚本：

- 条件句，例如“如果验收通过再合并”。
- 否定句，例如“还没验收”。
- 任务级 OK，例如“这个按钮 OK”。
- 历史状态描述，例如“0004 已经完成发布并验收了”。
- 不包含当前迭代合并意图的状态闲聊。

## 实现指导

- 保持原型代码和核心产品代码隔离。
- 优先选择满足已批准 spec 的最小结构化实现。
- 插件代码必须通过清晰的插件边界隔离。
- 插件配置要和插件代码分开持久化。
- 桌面通知应作为平台能力暴露给插件，不要写成某个插件内部的一次性实现。
- 修改行为、数据字段或验收标准时，同步更新当前 change 的 spec；如果产品意图或范围也发生变化，再同步更新增量 PRD。
- MVP 只使用本地持久化，不添加远程服务。
