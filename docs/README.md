# 文档迭代索引

本目录采用 change-first 组织方式：每次迭代以 `changes/<四位编号>-<slug>/` 为独立边界，保存该迭代采用的完整 PRD 快照，以及该次产生的 spec、plan 和 review。阅读或实施某次迭代时，应先进入对应 change 的 `README.md`，不要按文档类型跨迭代拼接上下文。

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

## 当前有效 PRD

当前事实源位于 Change 0003：

- [完整产品 PRD 快照](changes/0003-document-iteration-structure/prd/mvp-prd.md)
- [健康提醒插件需求](changes/0003-document-iteration-structure/prd/plugins/health-reminder.md)
- [JSON 工具插件需求](changes/0003-document-iteration-structure/prd/plugins/json-tools.md)
- [二维码生成器插件需求](changes/0003-document-iteration-structure/prd/plugins/qr-code-generator.md)
- [文档迭代治理 PRD](changes/0003-document-iteration-structure/prd/document-iteration-prd.md)

根目录不保存第二份 PRD 或 spec 正文；`docs/README.md` 只维护迭代索引、当前指针和流程，避免形成双事实源。

## 创建下一 change 的 SDD 流程

1. 分配下一个四位 Change ID，从上一 change 复制完整 `prd/` 到新 change；复制结果必须是独立普通文件。
2. 只在新 change 中更新 PRD，明确用户问题、范围、非目标和验收标准。
3. 在同一 change 的 `superpowers/specs/` 创建或更新 spec，完成歧义、矛盾和范围蔓延审查。
4. 使用 Superpowers `writing-plans` 在同一 change 的 `superpowers/plans/` 生成实施计划。
5. 使用 Superpowers 执行工作流实施；多任务工作优先使用 Subagent-Driven Development。
6. 在同一 change 的 `superpowers/reviews/` 记录 fresh verification、人工验收和剩余风险。
7. 收口时根据真实验收结果同步当前 change 的 `README.md` 状态、本文档的迭代索引与当前有效 PRD 指针，以及根 `AGENTS.md` 的当前产品 PRD 和插件文件路由；任一项未同步，不得将 change 标记为完成或声称交付完成。未来迭代不得回写该 change 的 PRD。

历史 change 的 PRD 是不可变快照。产品需求有变化时，必须先复制上一 change 的完整快照，再只修改新 change；不得通过符号链接、硬链接、“见上一版本”占位或直接回写历史文件来复用 PRD。
