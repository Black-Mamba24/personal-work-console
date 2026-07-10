# Change 0003：文档迭代结构

- Change ID：`0003-document-iteration-structure`
- 父迭代：[Change 0002：MVP 原生可靠性修复](../0002-native-reliability-hardening/README.md)
- 状态：实施中；文档迁移验收 review 待 Task 5 生成
- 类型：工程流程与文档治理，不改变产品行为

## 目标

将项目文档改为 change-first 结构，使每次迭代都能从单一目录找到完整且独立的 PRD 快照，以及本次产生的 spec、plan 和 review；同时由根文档索引提供唯一的迭代顺序与当前事实源指针。

## 非目标

本次不改变产品需求、应用代码、运行行为、持久化结构或依赖，不重写 Git 历史，也不引入文档生成器、脚手架或 CI 检查。

## 文档入口

完整产品 PRD 快照：

- [MVP PRD](prd/mvp-prd.md)
- [健康提醒插件需求](prd/plugins/health-reminder.md)
- [JSON 工具插件需求](prd/plugins/json-tools.md)
- [二维码生成器插件需求](prd/plugins/qr-code-generator.md)

本次文档治理产物：

- [文档迭代治理 PRD](prd/document-iteration-prd.md)
- [文档迭代目录技术规格](superpowers/specs/document-iteration-structure.md)
- [文档迭代目录迁移实施计划](superpowers/plans/document-iteration-migration.md)
- 验收 review：`superpowers/reviews/document-iteration-acceptance.md`（待 Task 5 生成）

spec、plan 和待生成的 review 均归属于本 change，不从历史 change 复制。

## 实现与验收

实施分支为 `codex/document-iteration-structure`。当前已建立 Change 0003 的完整产品 PRD 快照和根文档索引；仓库路由更新与旧活动引用清理属于 Task 4，完整迁移验收及 review 属于 Task 5。

## 剩余风险

Task 4 和 Task 5 尚未完成，因此当前不能声明整个文档迁移已完成；最终结构、全部 Markdown 链接、修改范围和历史快照独立性仍需在 Task 5 记录 fresh verification。
