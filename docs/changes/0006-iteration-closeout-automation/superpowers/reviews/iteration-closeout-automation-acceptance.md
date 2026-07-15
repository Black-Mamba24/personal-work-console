# 迭代收口自动化验收记录

## 状态

- Change ID：`0006-iteration-closeout-automation`
- 状态：实现完成，待用户验收
- 日期：2026-07-14

## 实现摘要

- 新增 `scripts/close-iteration.sh`，提供迭代收口入口。
- 新增 `scripts/close-iteration.test.sh`，覆盖成功路径、默认验证链短路、按已验证 merge SHA 推送 main、Git 状态读取失败（含 main worktree 列表与 staged diff）的阶段化报告、并发 main 变化、feature 清理保护、严格 rollback、whitespace 与精确文档路由门禁。
- 更新 `README.md`，说明手动运行方式和失败边界。
- 更新 `AGENTS.md`，记录当前迭代整体验收语义触发规则。
- 更新 `docs/README.md` 和本 change README，补齐当前 SDD 链路。

## 验证记录

- `bash -n scripts/close-iteration.sh`：通过
- `bash -n scripts/close-iteration.test.sh`：通过
- `bash scripts/close-iteration.test.sh`：通过
- `git diff --check`：通过
- `git diff --name-only main...HEAD`：确认未修改插件或应用运行时代码

## 对抗性审查

- Git hook 未引入；语义触发只在 `AGENTS.md` 中路由到脚本。
- 脚本固定运行在 `codex/<四位 Change ID>-<slug>` feature worktree，目标固定 `origin/main`。
- main 在预检、merge 前与 push 前均会重新校验；`rev-parse`、`worktree list` 等 Git 状态读取失败均以当前阶段和人工处理建议中止。`commit_feature` 仅把 `git diff --cached --quiet` 的退出码 `0` 视为无 staged 变更、`1` 视为存在 staged 变更，其他退出码中止并报告 index 读取失败。main push 使用已验证的 merge SHA，成功只表示 `origin/main` 接收该 SHA；推送命令启动后本地 `main` 再前移可以使本地 `main` 领先，必须人工处理，且不会被误推到 `origin/main`。
- feature cleanup 前要求 tracked、staged 与 unstaged 状态全部干净，只允许 `.codegraph/` 本地状态。
- main 验证失败仅在 merge commit、远端基线和 worktree 全部满足安全条件时自动回滚；任一脏状态都保留现场并转人工恢复。
- 自动回滚成功后，最终失败报告保持为 `validate_main`，避免把验证失败误报为内部 rollback 阶段失败。
- 自定义验证命令不能跳过 worktree、index 与提交范围 whitespace 检查。
- 文档门禁要求 `AGENTS.md` 与 `docs/README.md` 精确引用 PRD、spec、plan 和 review。
- 成功后只删除本地 feature worktree 和本地 feature 分支，远端 feature 分支保留；关键 Git 命令失败均输出阶段化人工恢复指引。main push 或其后的本地清理失败会提示 `origin/main` 可能已包含合并提交。

## 剩余风险

- 脚本测试使用临时仓库和轻量验证命令覆盖 Git 状态机；真实 Tauri release build 会在实际收口时由脚本默认验证链执行。
- 语义触发依赖 Codex 遵守 `AGENTS.md`，不是 Git 自身强制机制。
- main push 成功后若本地 cleanup 因并发修改失败，远端 main 已完成收口，但 feature worktree 与本地分支会保留供人工处理。
- 默认验证链和 SHA 推送回归测试使用临时 PATH/Git 包装验证控制流与推送源；真实收口仍需运行完整 npm、Cargo 与 Tauri 验证。

## Reviewer 修复复核

- 恢复 `.superpowers/sdd/task-3-report.md` 与 `main` 一致，未将任何 `.superpowers/sdd/*` 草稿文件加入本次提交。
- 重新执行 `git diff --name-only main...HEAD` 后，变更文件仅限本 change 要求的文档、脚本和仓库级说明文件；不包含 `.superpowers/sdd/task-3-report.md`。
- 修复最终整分支评审发现的 cleanup 数据丢失、main 基线过期、rollback 覆盖并发编辑、whitespace 覆盖不足、文档路由不完整与失败恢复提示缺失问题。
