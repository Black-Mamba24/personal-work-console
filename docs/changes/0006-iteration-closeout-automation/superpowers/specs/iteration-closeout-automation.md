# 迭代收口自动化技术规格

## 1. 文档状态

- Change ID：`0006-iteration-closeout-automation`
- 状态：已批准
- 日期：2026-07-14
- 产品参考：[Change 0006 增量产品需求](../../prd/iteration-prd.md)

本文档是 Change 0006 的已批准技术规格；用户已确认本规格，当前正在按本文件推进代码实施。本文件是本 change 的唯一代码实施指导文档。

## 2. 用户问题

本 change 解决一个流程问题：迭代通过验收后，人工将 feature 分支合并到 `main` 并推送容易被漏掉，导致下一轮迭代基于过期 `main` 开始。需要把这套收口动作收敛为一个可验证、可重复、失败可恢复的脚本，并让 Codex 在明确的整体验收语义下调用它。

## 3. 目标与成功标准

### 3.1 目标

- 新增 `scripts/close-iteration.sh`，作为迭代收口唯一执行入口。
- 在 `AGENTS.md` 增加语义触发规则，明确何时由 Codex 自动调用脚本。
- 在 README 或开发文档中说明手动运行方式、失败边界和恢复建议。
- 脚本严格识别 `codex/<四位 Change ID>-<slug>` feature worktree，并固定合入 `origin/main`。
- 脚本执行完整收口：预检、文档门禁、feature 验证、feature 提交/推送、`main` 合并、main 验证、推送 `main`、本地清理。
- 脚本在失败时保留可恢复现场，不把验证失败的合并推送到 `main`。
- 为脚本增加最小 shell 测试，覆盖成功路径和关键失败路径。

### 3.2 成功标准

- 合法 feature worktree 可以一键收口到 `main`，并在成功后删除本地 feature worktree 和本地 feature 分支。
- `main` 合并使用 `--no-ff` merge commit，提交信息由 Change ID 自动生成。
- 远端 feature 分支在成功后保留。
- `main != origin/main`、分支名不合法、找不到 `main` worktree、意外 untracked 文件、文档门禁失败或验证失败时，脚本中止且不推送 `main`。
- main 验证失败时，脚本回滚本地未推送的 `main` 合并，保留 feature 分支现场。
- 自动化测试可以在临时仓库内验证脚本的核心 Git 状态转换。

## 4. 非目标

- 不使用 Git hook 自动合并或推送。
- 不引入第三方依赖、后台服务、定时任务、CI/CD 流水线或 GitHub Bot。
- 不创建 GitHub PR，不删除远端 feature 分支。
- 不自动安装 App，不发布版本，不调整版本号。
- 不支持任意源分支、任意目标分支、任意远端或跨仓库合并。
- 不绕过验证强制推送。
- 不把 `.codegraph/` 纳入版本控制；脚本只在检查 untracked 文件时忽略它。

## 5. 总体架构

采用最小仓库内脚本方案：

- `scripts/close-iteration.sh`：Bash 脚本，使用系统 `git`、`npm`、`cargo` 和仓库已有命令完成收口。
- `scripts/close-iteration.test.sh`：Bash 测试脚本，使用临时 bare repo 和 worktree 验证核心流程。
- `README.md`：补充手动运行脚本、语义触发和失败恢复说明。
- `AGENTS.md`：补充 Codex 迭代收口规则。

脚本不依赖 Node/Rust 代码实现自己的控制流，避免为 Git 流程引入新的应用层抽象。脚本内部可以使用 Bash 函数拆分阶段，但不新增通用脚本框架。

## 6. 脚本入口与运行前提

### 6.1 命令

手动运行方式固定为：

```bash
scripts/close-iteration.sh
```

脚本不接受目标分支参数。目标分支固定为 `main`，远端固定为 `origin/main`。

### 6.2 当前 worktree

脚本必须从当前 Git worktree 解析：

- 当前分支名必须匹配 `codex/[0-9][0-9][0-9][0-9]-*`。
- Change ID 取分支名中的四位数字。
- 当前 worktree 视为 feature worktree。
- 当前仓库的 `git worktree list --porcelain` 必须能找到分支为 `main` 的 worktree。

不满足上述条件时中止。

### 6.3 main 同步门禁

脚本在预检时执行 `git fetch origin main`，确认以下条件并记录当时的 main HEAD 为 `expected_main_head`：

- 本地 `main` HEAD 等于 `origin/main`。
- 本地 `main` worktree 没有未提交变更。

feature push 完成后、main merge 开始前，脚本必须再次 fetch，并确认本地 main HEAD、`origin/main` 仍都等于 `expected_main_head`，且 main worktree 仍然干净。main 验证完成后、main push 开始前，脚本必须再次 fetch，并确认当前 HEAD 仍是脚本创建的 merge commit、该 merge commit 第一父提交等于 `expected_main_head`、`origin/main` 仍等于 `expected_main_head`，且 main worktree 仍然干净。

任一阶段发现本地 `main` 领先、落后、分叉、被并发推进或有未提交变更，脚本中止，不自动 pull、rebase 或 reset，也不把并发提交推送到 `origin/main`。

## 7. 文件状态门禁

### 7.1 feature worktree

脚本在 feature worktree 中必须检查：

- 允许 tracked 文件存在未暂存或已暂存变更。
- 允许已经显式 staged 的新文件。
- 不允许 `.codegraph/` 之外的 untracked 文件。

实现方式：

- 用 `git status --porcelain=v1` 解析文件状态。
- 只把 `?? .codegraph/` 和 `.codegraph/` 内路径视为可忽略。
- 其他 `??` 项导致中止。
- 提交前执行 `git add -u`，只自动暂存 tracked 变更；不自动 `git add .`。

如果用户需要提交新文件，必须在运行脚本前显式 staged。

成功推送 main 后、执行破坏性本地清理前，feature worktree 和 index 必须严格干净，只允许 `.codegraph/` 下的 untracked 本地状态。任何 tracked、staged、unstaged 或其他 untracked 变化都必须中止清理，保留 feature worktree 和本地 feature 分支，并输出人工恢复指引。

### 7.2 文档门禁

脚本必须根据 Change ID 检查以下路径：

```text
docs/changes/<change-id>-*/README.md
docs/changes/<change-id>-*/prd/iteration-prd.md
docs/changes/<change-id>-*/superpowers/specs/*.md
docs/changes/<change-id>-*/superpowers/plans/*.md
docs/changes/<change-id>-*/superpowers/reviews/*.md
```

并检查每个实际存在的 PRD、spec、plan 和 review 文件都有精确路由：

- `AGENTS.md` 包含对应的 `docs/changes/<change-dir>/...` 路径。
- `docs/README.md` 包含对应的 `changes/<change-dir>/...` 路径。

实现上只检查文件存在性和精确路径字符串，不做 Markdown 语义解析。

## 8. 验证命令

脚本在 feature 和 main 验证中始终先执行 worktree 与 index whitespace 检查：

```bash
git diff --check
git diff --cached --check
```

feature 最终提交前还必须检查 `expected_main_head..HEAD` 范围内已经提交的 feature 内容；main merge 后必须检查 `expected_main_head..main_merge_commit` 范围。随后默认验证命令按顺序执行：

```bash
npm run test --workspaces --if-present
npm run build --workspace apps/desktop
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run tauri -- build
```

同一组验证必须在 feature worktree 和合并后的 main worktree 各运行一次。

为了测试脚本自身的 Git 状态机，允许一个内部环境变量覆盖完整验证命令：

```bash
PWC_CLOSE_ITERATION_VALIDATE_CMD='...'
```

当该变量存在时，脚本在 feature 和 main 两处都执行该命令替代 npm、Cargo 与 Tauri 默认验证链，但不能替代 worktree、index 或提交范围的 whitespace 检查。正式文档只说明这是脚本测试入口，不作为日常收口推荐用法。

## 9. 收口状态机

脚本按以下阶段执行，每个阶段失败都立即中止：

1. `preflight_feature`：校验 feature 分支名、Change ID、feature 文件状态。
2. `preflight_main`：找到 main worktree，fetch `origin/main`，校验 main 与远端一致且干净。
3. `check_docs`：校验当前 change 文档、`docs/README.md` 和 `AGENTS.md` 引用。
4. `validate_feature`：在 feature worktree 执行验证命令。
5. `commit_feature`：执行 `git add -u`；若存在 staged diff，提交 `chore: close change <id>`；若无 staged diff，跳过提交。
6. `push_feature`：推送当前 feature 分支到 `origin`。
7. `merge_main`：重新 fetch 并确认 main 仍等于预检记录且 worktree 干净，再执行 `git merge --no-ff <feature-branch> -m "merge: bring change <id> into main"`。
8. `validate_main`：在 main worktree 执行验证命令。
9. `push_main`：重新验证 merge 第一父提交、main HEAD、`origin/main` 和 worktree 状态后，将已验证的 `main_merge_commit_full` 推送到 `refs/heads/main`，不以可变的本地 `main` 引用作为推送源。成功标准是 `origin/main` 接收该 SHA；如果推送命令启动后本地 `main` 被并发推进，本地 `main` 可以领先于 `origin/main`，由人工处理，脚本不得推送该无关提交。
10. `cleanup_local_feature`：确认 feature worktree/index 严格干净，仅清除允许的 `.codegraph/` 状态，再删除 feature worktree 和本地 feature 分支。

脚本输出必须标明当前阶段。成功时输出摘要：

- Change ID
- feature 分支
- feature commit，若本次没有新 commit 则标记为 skipped
- main merge commit
- main push 结果
- 本地清理结果

## 10. 失败处理

### 10.1 合并前失败

预检、文档门禁、feature 验证、feature commit 或 feature push 失败时：

- 不切换或修改 main。
- 不删除 feature worktree。
- 输出失败阶段和人工处理建议。

### 10.2 main 合并失败

`git merge --no-ff` 失败时：

- 保留 main worktree 的冲突现场。
- 不推送 main。
- 不删除 feature worktree。
- 输出需要人工处理冲突的提示。

脚本不自动 `merge --abort`，因为冲突现场是排查依据。

### 10.3 main 验证失败

main 合并成功但验证失败时，只有同时满足以下条件才自动回滚：

- main HEAD 仍是脚本创建的 merge commit。
- `origin/main` 仍等于 `expected_main_head`。
- main worktree 不存在 tracked、staged、unstaged 或 untracked 变化。

条件全部满足时，将 main worktree 回滚到 `expected_main_head`。
- 不推送 main。
- 保留 feature worktree 和本地 feature 分支。
- 保留已推送的远端 feature 分支。
- 输出失败阶段和后续修复建议，并在验证步骤失败时标明对应验证步骤。

回滚成功后，最终失败报告仍归属 `validate_main`；`rollback_main_merge` 只记录内部操作。

任一条件不满足时拒绝自动回滚，保留全部现场并输出人工恢复指引。脚本不得根据 merge 涉及的路径推断脏文件归属，也不得对 feature worktree 或远端执行破坏性操作。

### 10.4 main 推送失败

main 验证通过但推送失败时：

- 保留本地 main 合并提交。
- 保留 feature worktree 和本地 feature 分支。
- 不自动重试、不自动 pull/rebase。
- 输出失败阶段和需要人工检查远端状态的提示；由于推送可能在客户端报错前已被远端接受，提示 `origin/main` 可能已包含合并提交。

### 10.5 main 推送后的本地清理失败

`cleanup_local_feature` 在 main push 成功后失败时：

- `origin/main` 可能已包含合并提交，脚本不得暗示远端一定未变化。
- 保留尚未删除的 feature worktree 和本地 feature 分支。
- 输出失败阶段及可执行的本地人工清理建议。

## 11. 语义触发规则

`AGENTS.md` 增加一节“迭代收口自动化”，规则如下：

- 当用户明确表达当前整个迭代已验收通过、已完成、已经 OK 或可以合并 main 并推送时，Codex 必须直接运行 `scripts/close-iteration.sh`。
- 该语句本身是执行授权，不再二次确认。
- 如果脚本中止，Codex 必须报告失败阶段和脚本输出中的人工处理建议。
- 条件句、否定句、任务级 OK、历史 change 状态描述和状态闲聊不得触发脚本。

示例触发语义：

- `0006 全部验收通过，合并 main 分支，提交并推送`
- `当前迭代已经 OK，可以收口`
- `迭代分支验收通过`

示例非触发语义：

- `如果验收通过再合并`
- `我还没验收`
- `这个按钮 OK`
- `0004 已经完成发布并验收了`

## 12. 测试方案

新增 `scripts/close-iteration.test.sh`，使用临时目录构造测试仓库：

- 创建 bare `origin`。
- 创建 main worktree 并推送 `origin/main`。
- 创建 `codex/0006-test-change` feature worktree。
- 创建最小 change 文档、`docs/README.md`、`AGENTS.md`。
- 通过 `PWC_CLOSE_ITERATION_VALIDATE_CMD=true` 跳过重型验证，验证成功路径。

测试至少覆盖：

1. 成功路径：feature 提交、feature 推送、`--no-ff` 合并、main 推送、本地 feature worktree 删除、本地 feature 分支删除、远端 feature 分支保留。
2. 意外 untracked 文件：脚本中止，不提交、不推送、不碰 main。
3. `main != origin/main`：脚本中止，不合并。
4. main 验证失败：用验证命令在 main 上返回失败，确认本地 main 回滚到合并前提交，`origin/main` 未变化，feature worktree 保留。
5. feature push 后 tracked 文件被修改：确认 cleanup 拒绝删除 feature worktree 和本地分支，并保留脏文件。
6. feature push 期间本地 main 前移：确认 merge 前中止，且不把并发 main commit 推送到远端。
7. main 验证失败且产生 tracked 或 untracked 变化：确认拒绝自动回滚并保留现场；无副作用失败仍可安全回滚。
8. 自定义验证命令启用时存在 staged trailing whitespace：确认 feature 验证失败且不提交。
9. PRD、spec、plan 或 review 精确路由缺失：确认文档门禁失败。

测试脚本不需要覆盖完整 npm/cargo/Tauri 构建；那些命令由真实收口流程执行。

## 13. 实施约束

- Bash 脚本使用 `set -Eeuo pipefail`。
- 不使用交互式 Git 命令。
- 不使用 `git reset --hard` 处理用户 feature worktree。
- main 验证失败回滚只允许作用于 main worktree 的未推送 merge commit。
- 不修改健康提醒、JSON 工具、二维码生成器或 AI资讯插件代码。
- 不引入新依赖。
- 所有新增文档使用中文。
- 代码注释如需出现，使用中文，并且只解释不明显的阶段边界。

## 14. 验收标准

- 手动运行 `scripts/close-iteration.test.sh` 通过。
- 对脚本做 dry-run 式人工审查，确认失败路径不会推送 `main`。
- README 中可以找到脚本手动运行方式和失败恢复边界。
- `AGENTS.md` 中可以找到语义触发规则。
- 代码审查确认没有引入 Git hook、后台服务、CI、PR 自动化或远端 feature 分支删除。
- Change 0006 的 PRD、spec、plan、review 在收口时都存在，并被 `docs/README.md` 与 `AGENTS.md` 引用。
