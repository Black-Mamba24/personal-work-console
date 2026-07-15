# Change 0006：迭代收口自动化

- Change ID：`0006-iteration-closeout-automation`
- 父迭代：[Change 0005：AI资讯插件与 README 更新](../0005-ai-news-plugin-and-readme-refresh/README.md)
- 状态：已实现；2026-07-15 用户验收通过
- 类型：研发流程、Git 收口脚本、文档规则

## 目标

把“迭代验收通过后，将当前迭代分支提交、合并到 `main`、验证并推送”的人工流程打包成可重复执行的脚本，并让 Codex 在明确的整体验收语义下自动调用该脚本，避免迭代完成后忘记合入 `main`。

## 当前范围

- 新增迭代收口脚本，执行 feature 验证、feature 提交与推送、`main` 合并、合并后验证、`main` 推送和本地清理。
- 新增语义触发规则：只有用户明确表达“当前整个迭代已验收/完成/可以收口”时，Codex 才自动执行脚本。
- 明确不使用 Git hook 承载语义触发；hook 不理解聊天语义，也不适合自动 merge/push。
- 脚本必须在 `codex/<四位 Change ID>-<slug>` 迭代 worktree 中运行，并固定合入 `origin/main`。
- 脚本在 `main` 与 `origin/main` 不完全一致、存在意外未跟踪文件、文档门禁或验证失败时中止；成功只表示 `origin/main` 已接收验证过的 merge SHA。
- 成功后保留远端 feature 分支，只删除本地 feature worktree 和本地 feature 分支。

## 当前已确认决策

- 收口范围采用完整收口：文档门禁、验证、feature commit/push、`--no-ff` 合并 `main`、合并后验证、推送 `main`、本地清理。
- 用户明确的整体验收/完成语句本身就是执行授权，不再二次确认。
- 条件句、否定句、任务级 OK、历史状态描述不触发自动收口。
- 脚本严格自动识别分支和 worktree，不支持任意分支合并。
- 自动暂存 tracked 变更和已经显式 staged 的新文件；意外 untracked 文件导致中止，`.codegraph/` 例外。
- 提交信息由脚本按 Change ID 自动生成。
- 如果 feature 已推送但 `main` 合并后验证失败，回滚本地未推送的 `main` 合并，保留远端 feature 分支，不推送 `main`。
- `main` 推送失败时不自动重试、不自动 rebase，保留现场供人工处理。
- 若验证后本地 `main` 被并发推进，本地 `main` 可以领先于 `origin/main`，必须人工处理；脚本只推送已验证的 merge SHA，不会推送该无关提交。
- 本次不做 App 本地安装、发布、CI、GitHub PR 或远端 feature 分支删除。

## 文档状态

本 change 只记录相对父迭代的增量产品需求，不复制历史全量 PRD：

- [Change 0006 增量产品需求](prd/iteration-prd.md)

当前 SDD 产物：

- [迭代收口自动化技术规格](superpowers/specs/iteration-closeout-automation.md)
- [迭代收口自动化实施计划](superpowers/plans/iteration-closeout-automation.md)
- [迭代收口自动化验收记录](superpowers/reviews/iteration-closeout-automation-acceptance.md)

已实现；2026-07-15 用户验收通过。
