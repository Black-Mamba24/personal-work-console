# 迭代收口自动化验收记录

## 状态

- Change ID：`0006-iteration-closeout-automation`
- 状态：实现完成，待用户验收
- 日期：2026-07-14

## 实现摘要

- 新增 `scripts/close-iteration.sh`，提供迭代收口入口。
- 新增 `scripts/close-iteration.test.sh`，覆盖成功路径与关键失败路径。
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
- `main != origin/main`、意外 untracked 文件、文档门禁或验证失败均会中止。
- main 验证失败会回滚本地未推送 merge commit，不推送 `main`。
- 成功后只删除本地 feature worktree 和本地 feature 分支，远端 feature 分支保留。

## 剩余风险

- 脚本测试使用临时仓库和轻量验证命令覆盖 Git 状态机；真实 Tauri release build 会在实际收口时由脚本默认验证链执行。
- 语义触发依赖 Codex 遵守 `AGENTS.md`，不是 Git 自身强制机制。

## Reviewer 修复复核

- 恢复 `.superpowers/sdd/task-3-report.md` 与 `main` 一致，未将任何 `.superpowers/sdd/*` 草稿文件加入本次提交。
- 重新执行 `git diff --name-only main...HEAD` 后，变更文件仅限本 change 要求的文档、脚本和仓库级说明文件；不包含 `.superpowers/sdd/task-3-report.md`。
