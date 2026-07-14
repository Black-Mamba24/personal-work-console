# Change 0006 增量产品需求

## 1. 文档状态与定位

- 状态：已确认
- 日期：2026-07-14
- 父迭代：[Change 0005：AI资讯插件与 README 更新](../../0005-ai-news-plugin-and-readme-refresh/README.md)
- 需求基线：Change 0003 全量产品需求基线 + Change 0004/0005 增量产品需求

本文档只记录 Change 0006 相对父迭代新增、修改或废止的产品与研发流程需求，不重复未变化的历史需求。PRD 用于表达需求，不直接指导代码实施；本 change 的代码只能以用户确认后的 Change 0006 spec 为指导。

## 2. 用户问题

- 迭代完成并验收通过后，仍需要人工记住将 feature 分支合并到 `main` 并推送；一旦漏掉这一步，下一轮迭代可能从旧 `main` 创建分支，导致本地部署或开发基线落后。
- 手工执行收口流程包含多个高风险步骤：提交 feature、推送 feature、切换 `main`、合并、验证、推送、清理 worktree。任何一步遗漏或顺序错误，都可能造成 `main` 与真实验收状态不一致。
- 用户希望通过类似“迭代分支已完成”“迭代分支验收通过”“当前迭代已经 OK”的语义触发收口能力，但 Git hook 本身无法理解聊天语义，也不适合在 Git 操作期间自动触发 merge/push。
- 该能力必须足够严格：宁可中止并要求人工处理，也不能误把错误分支、过期 `main`、意外文件或验证失败的代码推送到 `main`。

## 3. 本次产品增量

### 3.1 收口脚本

- 新增一个仓库内脚本，作为迭代收口的唯一执行入口。
- 脚本必须完成完整收口流程：
  - 校验当前 feature 分支和 worktree。
  - 校验 `main` worktree 与 `origin/main` 完全一致。
  - 校验当前 change 文档状态。
  - 在 feature worktree 运行完整验证。
  - 提交并推送 feature 分支。
  - 以 `--no-ff` 合并到 `main`。
  - 在合并后的 `main` 上重新运行完整验证。
  - 推送 `main`。
  - 清理本地 feature worktree 和本地 feature 分支。
- 脚本必须固定目标为 `origin/main`，不支持传入任意目标分支。
- 收口成功仅表示 `origin/main` 已接收通过验证的 merge SHA；如果验证后本地 `main` 被并发推进，本地 `main` 可以领先于 `origin/main`，必须人工处理，脚本不得推送该无关提交。
- 脚本必须在 `codex/<四位 Change ID>-<slug>` 迭代分支中运行；Change ID 从分支名解析。
- 脚本必须自动生成提交信息：
  - feature commit：`chore: close change <Change ID>`
  - merge commit：`merge: bring change <Change ID> into main`

### 3.2 语义触发

- 在仓库协作规则中增加迭代收口触发规则。
- 当用户明确表达“当前整个迭代已验收/完成/可以收口”时，Codex 必须直接调用收口脚本。
- 该语句本身就是执行授权，不再二次确认。
- 以下语义不得触发收口：
  - 条件句，例如“如果验收通过就合并”。
  - 否定句，例如“还没验收”。
  - 任务级 OK，例如“这个按钮 OK”。
  - 历史状态描述，例如“0004 已经结束”。
  - 状态闲聊或不包含合并意图的描述。

### 3.3 文件与变更门禁

- 脚本自动暂存 tracked 文件变更。
- 用户已经显式 staged 的新文件允许随 feature commit 一起提交。
- 意外 untracked 文件必须导致中止，避免把未知文件遗漏在 feature 分支之外。
- `.codegraph/` 是本地索引目录，可以被脚本忽略，不作为中止原因。
- 如果没有可提交变更，脚本可以跳过 feature commit，但仍必须继续执行合并前验证和 main 合并流程。

### 3.4 文档门禁

- 脚本必须检查当前 change 的核心文档存在：
  - `docs/changes/<change-id>/README.md`
  - `docs/changes/<change-id>/prd/iteration-prd.md`
  - `docs/changes/<change-id>/superpowers/specs/*.md`
  - `docs/changes/<change-id>/superpowers/plans/*.md`
  - `docs/changes/<change-id>/superpowers/reviews/*.md`
- 脚本必须检查 `docs/README.md` 已包含当前 Change ID。
- 脚本必须检查 `AGENTS.md` 已包含当前 Change ID 的 PRD、spec、plan 和 review 路由。
- 任一文档门禁失败时，不提交、不推送、不合并 `main`。

### 3.5 验证门禁

- feature 分支和合并后的 `main` 都必须运行同一组完整验证：
  - `git diff --check`
  - `npm run test --workspaces --if-present`
  - `npm run build --workspace apps/desktop`
  - `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check`
  - `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
  - `npm run tauri -- build`
- 验证失败必须中止流程。
- 本次不自动安装 App，也不执行发布流程。

### 3.6 失败与回滚

- 任一步失败都必须打印失败阶段和可执行的下一步人工处理建议；验证失败还应标明失败的验证步骤。
- 预检、文档门禁或 feature 验证失败：不提交、不推送、不碰 `main`。
- feature 已推送但 `main` 合并后验证失败：回滚本地未推送的 `main` 合并，保留远端 feature 分支，不推送 `main`，不清理本地 feature worktree。
- `main` 推送失败：保留本地 main 合并提交和 feature worktree，不自动重试、不自动 rebase。
- 成功推送 `main` 后，删除本地 feature worktree 和本地 feature 分支，保留远端 feature 分支用于追溯。
- 成功推送 `main` 后若本地清理失败，必须明确说明 `origin/main` 可能已包含合并提交，并保留本地现场供人工完成清理。

## 4. 非目标

- 不使用 Git hook 自动合并或推送。
- 不新增后台服务、定时任务、CI/CD 流水线或 GitHub Bot。
- 不创建 GitHub PR，不自动删除远端 feature 分支。
- 不自动执行本地 App 安装、发布或版本号升级。
- 不支持任意分支、任意远端、任意目标分支或跨仓库合并。
- 不绕过验证强行推送 `main`。
- 不替代人工产品验收；脚本只在用户已经表达整体验收/完成语义后执行。

## 5. 产品验收标准

### 5.1 触发语义

- 当用户明确表达当前整个迭代验收通过、完成或可以收口时，Codex 会调用收口脚本。
- 条件句、否定句、任务级 OK、历史 change 状态描述不会触发脚本。
- 触发后不再二次确认，但任何脚本门禁失败都会立即中止。

### 5.2 成功路径

- 在合法 feature worktree 中运行脚本，可以完成 feature 验证、提交、推送、`main` 合并、main 验证、推送和本地清理。
- `main` 合并必须使用 `--no-ff` merge commit。
- 成功后 `origin/main` 接收已验证的 merge SHA，远端 feature 分支保留，本地 feature worktree 和本地 feature 分支被删除。
- 若本地 `main` 在验证后被并发推进，它可以领先于 `origin/main`；该本地无关提交由人工处理，脚本不得将其推送。

### 5.3 失败路径

- 当前分支不是 `codex/<四位 Change ID>-<slug>` 时中止。
- 找不到 `main` worktree 时中止。
- 本地 `main` 与 `origin/main` 不完全一致时中止。
- 存在 `.codegraph/` 之外的意外 untracked 文件时中止。
- 文档门禁失败时中止。
- feature 验证失败时不提交、不推送、不碰 `main`。
- main 验证失败时回滚本地 `main` 合并，不推送 `main`，保留 feature 分支现场。

### 5.4 文档与可维护性

- 根 README 或开发文档说明脚本的手动运行方式、触发语义、成功结果和失败恢复边界。
- `AGENTS.md` 明确记录迭代收口语义触发规则。
- 脚本有最小自动化测试覆盖成功路径和关键失败路径。
