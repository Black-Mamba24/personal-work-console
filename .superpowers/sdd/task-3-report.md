# Task 3: Main Validation Failure Rollback

## Status

已完成。新增主分支验证失败时的本地合并回滚，并保留 feature worktree 与远端 feature 分支。

## TDD 证据

先加入 `test_main_validation_failure_rolls_back_local_main_only`，运行：

```sh
bash scripts/close-iteration.test.sh
```

测试按预期失败，原因是输出中没有 `rollback`，现有实现未执行回滚。

随后实现 `rollback_main_merge`，并让 `validate_main` 在验证失败时先回滚，再以失败状态退出。重新运行完整测试通过。

## 修改

- `scripts/close-iteration.sh`
  - 新增 `rollback_main_merge`，使用 `main_before_merge` 执行 `git reset --merge`。
  - 主分支验证失败时执行回滚，并报告 feature 分支现场已保留。
- `scripts/close-iteration.test.sh`
  - 新增主验证失败回归测试，验证本地 `main` 回到合并前提交、`origin/main` 不变、feature worktree 和远端 feature 分支保留。

未修改 `docs/README.md`、`AGENTS.md` 或其他文件。

## Commit(s)

- `f1ae315 fix: roll back main when closeout validation fails`

## 验证

- RED：新增测试在未实现回滚时失败。
- GREEN：`bash scripts/close-iteration.test.sh` 通过，输出 `close-iteration tests passed`。
- `bash -n scripts/close-iteration.sh scripts/close-iteration.test.sh` 通过。
- `git diff --check` 通过。
- 提交后重新运行完整 shell 测试通过。
- 提交后代码相关工作树干净；本报告文件按任务要求单独更新，未纳入该提交。

## 自审

- 回滚仅发生在 `validate_main` 失败路径，不影响成功 closeout。
- 回滚使用合并前提交值，不执行远端回滚，因此不会修改 `origin/main`。
- 失败路径在 `push_main` 和 `cleanup_local_feature` 之前退出，因此 feature 现场保留。
- 未发现超出 Task 3 范围的改动。

## Concerns

无。未运行项目级 npm、Cargo 或 Tauri 验证，因为本任务仅涉及 shell closeout 脚本，指定的完整 shell 测试已通过。

## 第二次审查修复记录

- 修复原因：`rollback_main_merge` 使用 `reset --hard` 前未确认本地 `main` 仍是本脚本创建的合并提交，也未确认 `origin/main` 仍是合并前提交，存在误重置后续人工提交的风险。
- 实现：单独保存完整合并提交哈希 `main_merge_commit_full`；回滚前刷新并校验本地 `HEAD == main_merge_commit_full` 且 `origin/main == main_before_merge`。任一条件不满足时拒绝自动回滚，并要求手动恢复。
- 新增回归测试：验证命令在 `main` 合并后创建新的本地提交并失败时，脚本拒绝回滚，本地 `main` 保留该先进提交，`origin/main` 和 feature worktree 保持不变。

## 第二次修复验证

- RED：新增 `test_main_validation_failure_refuses_rollback_after_main_advances` 后，旧实现会执行回滚，测试因输出缺少“手动”而失败。
- GREEN：`bash scripts/close-iteration.test.sh` 通过，输出 `close-iteration tests passed`；既有验证命令修改已跟踪文件的回滚测试也通过。
- `git diff --check` 通过。
- `bash -n scripts/close-iteration.sh scripts/close-iteration.test.sh` 通过。

## Reviewer 修复记录

- RED：将主验证命令改为先修改合并引入的已跟踪文件 `feature.txt`，再以非零状态退出；原有 `git reset --merge` 未能恢复本地 `main`，回归测试失败并报告本地 `main` 未回到合并前提交。
- GREEN：`rollback_main_merge` 改为在预检确认干净且由脚本创建的主工作树中执行 `git reset --hard "$main_before_merge"`。
- 验证：`bash scripts/close-iteration.test.sh` 通过，输出 `close-iteration tests passed`；回归测试同时确认本地 `main` 恢复、`origin/main` 未变化、feature worktree 保留、远端 feature 分支保留。
- 额外检查：`bash -n scripts/close-iteration.sh scripts/close-iteration.test.sh` 和 `git diff --check` 通过。

## 第三次审查修复记录

- 修复原因：在主分支验证修改合并范围外的已跟踪文件后，`git reset --hard` 会删除这类无关的本地修改。
- 实现：回滚前计算脚本创建的合并提交相对第一父提交的变更路径；检查 `git diff HEAD` 的全部已跟踪脏路径。若发现范围外路径，拒绝自动回滚并提示手动恢复；合并范围内的脏路径仍允许回滚。
- 新增回归测试：`test_main_validation_failure_refuses_rollback_with_unrelated_dirty_path` 让主验证修改既有的 `README.md` 后失败，断言自动回滚被拒绝、local main 保留在合并提交、`README.md` 修改和 feature worktree 均保留供手动恢复。

## 第三次修复验证

- RED：新增回归测试在旧实现下失败，原有逻辑会执行 `reset --hard`，输出不包含手动恢复提示。
- GREEN：`bash scripts/close-iteration.test.sh` 通过，输出 `close-iteration tests passed`；既有修改合并路径内 `feature.txt` 后仍可回滚的测试继续通过。
- `bash -n scripts/close-iteration.sh scripts/close-iteration.test.sh` 通过。
- `git diff --check` 通过。

## 第四次审查修复记录

- 修复原因：回滚前只检查已跟踪脏路径，未跟踪文件不会出现在 `git diff --name-only HEAD` 中；当 feature 删除 tracked `old.txt`、验证阶段重新创建同名未跟踪文件时，`reset --hard` 可能覆盖该文件。
- 实现：在 `reset --hard` 前扫描完整 `git status --porcelain=v1`；发现任意 `??` 路径时拒绝自动回滚，并输出未跟踪文件与手动恢复提示。合并范围内已跟踪脏路径的既有允许行为保持不变。
- 新增回归测试：`test_main_validation_failure_refuses_rollback_with_untracked_overwrite_risk` 验证同名未跟踪 `old.txt` 被保留、内容不被覆盖、main 停留在合并提交且 feature worktree 保留。

## 第四次修复验证

- RED：新增回归测试在旧实现下失败，输出没有“未跟踪”拒绝信息，且旧逻辑会继续回滚。
- GREEN：`bash scripts/close-iteration.test.sh` 通过，输出 `close-iteration tests passed`。
- `bash -n scripts/close-iteration.sh scripts/close-iteration.test.sh` 通过。
- `git diff --check` 通过。

## 第四次审查 Concerns

无。未运行项目级 npm、Cargo 或 Tauri 验证，因为本次修复仅涉及 shell closeout 回滚保护，指定的完整 shell 测试已通过。
