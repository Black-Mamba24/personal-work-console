# Change 0001：MVP

- Change ID：`0001-mvp`
- 父迭代：无
- 状态：已实现；历史原生手动验收结果以 review 为准
- 类型：产品 MVP

## 目标

提供本地优先的 macOS 桌面工作台，验证插件发现、添加、移除与恢复、网格布局编辑和本地持久化，并交付健康提醒、JSON 工具和二维码生成器三个内置插件。

## 非目标

不包含 AI 模型调用、API Key、云同步、用户账号、团队协作、插件市场、第三方插件包、跨设备同步或 Windows/Linux 支持。

## 文档入口

- [MVP PRD](prd/mvp-prd.md)
- [健康提醒插件需求](prd/plugins/health-reminder.md)
- [JSON 工具插件需求](prd/plugins/json-tools.md)
- [二维码生成器插件需求](prd/plugins/qr-code-generator.md)
- [MVP 技术设计](superpowers/specs/mvp-technical-design.md)
- [MVP UI/交互设计](superpowers/specs/mvp-ui-interaction-design.md)
- [MVP 实施计划](superpowers/plans/mvp-implementation.md)
- [MVP 验收记录](superpowers/reviews/mvp-acceptance.md)

## 实现与验收

MVP 已按实施计划完成并进入当前 Git 历史。自动化验证、原生 `.app` 启动和历史手动验收结果以 [MVP 验收记录](superpowers/reviews/mvp-acceptance.md) 为准。

## 剩余风险

历史验收未在原生 `.app` 中直接完成 macOS 通知中心目视确认；该项保留为未验证，不因本次文档迁移改写结论。
