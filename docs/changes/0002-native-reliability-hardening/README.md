# Change 0002：MVP 原生可靠性修复

- Change ID：`0002-native-reliability-hardening`
- 父迭代：`0001-mvp`
- 状态：已实现；自动化、Rust、Tauri `.app` 构建和启动已通过；剪贴板、通知与睡眠/退出等真实交互仍受辅助访问限制，详见 review
- 类型：原生可靠性修复

## 目标

在不扩展 MVP 产品范围的前提下，修复原生权限、提醒补发、持久化可靠性、依赖可复现性和布局恢复问题，使已有 macOS 桌面能力具备可复核的自动化与原生验收记录。

## 非目标

不新增 AI、账号、云同步、插件市场、第三方插件包或远程服务；不迁移到 Rust 定时器或系统后台任务，不增加通用 schema/迁移框架，也不重构工作台整体组件结构。

## 文档入口

- [MVP PRD 快照](prd/mvp-prd.md)
- [健康提醒插件需求快照](prd/plugins/health-reminder.md)
- [JSON 工具插件需求快照](prd/plugins/json-tools.md)
- [二维码生成器插件需求快照](prd/plugins/qr-code-generator.md)
- [原生可靠性修复 spec](superpowers/specs/mvp-native-reliability-hardening.md)
- [原生可靠性修复实施计划](superpowers/plans/mvp-native-reliability-hardening.md)
- [原生可靠性修复验收记录](superpowers/reviews/mvp-native-reliability-hardening-acceptance.md)

## 实现与验收

本迭代实现已进入当前 Git 历史。自动化验证共 105 个测试通过，Rust 测试 4/4 通过，Tauri `.app` 构建和启动通过；完整证据与未验证项见[原生可靠性修复验收记录](superpowers/reviews/mvp-native-reliability-hardening-acceptance.md)。

## 剩余风险

受 macOS 辅助访问限制，真实剪贴板、通知授权与拒绝、应用退出/睡眠恢复以及保存失败与重试交互仍未完成原生端到端验证；自动化覆盖与具体风险以验收记录为准。
