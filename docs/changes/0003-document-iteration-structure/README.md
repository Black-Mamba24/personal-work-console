# Change 0003：文档迭代结构

- Change ID：`0003-document-iteration-structure`
- 父迭代：[Change 0002：MVP 原生可靠性修复](../0002-native-reliability-hardening/README.md)
- 状态：迁移完成，验收结果见 review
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
- [文档迭代目录验收记录](superpowers/reviews/document-iteration-acceptance.md)

spec、plan 和 review 均归属于本 change，不从历史 change 复制。

## 实现与验收

实施分支为 `codex/document-iteration-structure`。文档迁移、仓库路由更新、旧活动引用清理和完整迁移验收均已完成；fresh verification 与未覆盖项见[文档迭代目录验收记录](superpowers/reviews/document-iteration-acceptance.md)。

## 剩余风险

本次文档迁移门禁未发现结构、链接、快照独立性或修改范围风险。Task 5 未重新运行产品测试、构建或原生交互验收，也未检查客户端运行状态；这些未覆盖项及扫描边界见验收记录，客户端保持运行状态由控制器在合并与发布前最终复核。
