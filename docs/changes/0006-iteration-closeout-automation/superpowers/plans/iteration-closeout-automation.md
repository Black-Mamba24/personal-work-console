# 迭代收口自动化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增一个可重复运行的迭代收口脚本，把已验收 feature 分支安全提交、验证、合并到 `main`、推送并清理本地 worktree。

**Architecture:** 使用 Bash 脚本直接调用仓库已有 `git`、`npm`、`cargo` 命令，不引入新依赖。核心脚本负责真实收口状态机，测试脚本用临时 bare repo 和 worktree 覆盖成功路径与失败路径，文档只记录手动入口和 Codex 语义触发规则。

**Tech Stack:** Bash, Git worktree, npm workspaces, Cargo, Tauri CLI, Markdown.

## Global Constraints

- 唯一执行入口是 `scripts/close-iteration.sh`。
- 脚本必须在 `codex/<四位 Change ID>-<slug>` feature worktree 中运行，目标固定为 `origin/main`。
- 不接受目标分支参数，不支持任意远端或跨仓库合并。
- 本地 `main` HEAD 必须等于 `origin/main`，且 main worktree 必须干净；否则中止，不自动 pull/rebase/reset。
- 自动暂存 tracked 变更只允许使用 `git add -u`；已经 staged 的新文件可以提交；`.codegraph/` 之外的 untracked 文件必须中止。
- 默认验证命令固定为 `git diff --check`、`npm run test --workspaces --if-present`、`npm run build --workspace apps/desktop`、`cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check`、`cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`、`npm run tauri -- build`。
- 测试脚本可以通过 `PWC_CLOSE_ITERATION_VALIDATE_CMD` 覆盖重型验证命令；日常使用不推荐覆盖。
- main 验证失败时只回滚脚本刚创建、尚未推送的 main merge commit，不破坏 feature worktree 或远端。
- 成功后删除本地 feature worktree 和本地 feature 分支，保留远端 feature 分支。
- 不使用 Git hook，不创建 PR，不删除远端 feature 分支，不自动安装 App，不发布版本。
- 不修改健康提醒、JSON 工具、二维码生成器或 AI资讯插件代码。
- 新增文档使用中文；代码注释如需出现，使用中文。

---

## File Structure

- Create `scripts/close-iteration.sh`: 迭代收口主脚本，包含预检、文档门禁、验证、feature 提交/推送、main 合并/验证/推送、本地清理和失败处理。
- Create `scripts/close-iteration.test.sh`: 无框架 shell 测试，使用临时 bare repo 与 worktree 构造成功和失败场景。
- Modify `README.md`: 增加迭代收口脚本的手动运行方式、触发语义、失败恢复边界。
- Modify `AGENTS.md`: 增加 Change 0006 路由和“迭代收口自动化”触发规则。
- Modify `docs/README.md`: 将 Change 0006 状态更新到已批准 spec/计划进行中，并添加 plan 链路。
- Create `docs/changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md`: 最终验收记录，在实现完成和验证通过后写入。

### Task 1: Preflight Gates and Test Harness

**Files:**
- Create: `scripts/close-iteration.sh`
- Create: `scripts/close-iteration.test.sh`

**Interfaces:**
- Produces: `scripts/close-iteration.sh` executable Bash script.
- Produces: shell functions inside script: `fail(stage, message)`, `parse_context()`, `ensure_feature_status()`, `ensure_main_ready()`, `ensure_change_docs()`.
- Produces: test helpers inside `scripts/close-iteration.test.sh`: `make_repo()`, `make_feature_worktree()`, `write_change_docs(change_id)`, `run_close(worktree, expected_status)`.

- [x] **Step 1: Write failing preflight tests**

Add `scripts/close-iteration.test.sh` with these tests first:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_UNDER_TEST="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/close-iteration.sh"
TMP_ROOT=""

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

assert_contains() {
  local haystack="$1"
  local needle="$2"
  [[ "$haystack" == *"$needle"* ]] || fail "expected output to contain: $needle"
}

make_repo() {
  TMP_ROOT="$(mktemp -d)"
  git init --bare "$TMP_ROOT/origin.git" >/dev/null
  git clone "$TMP_ROOT/origin.git" "$TMP_ROOT/main" >/dev/null 2>&1
  git -C "$TMP_ROOT/main" config user.name "Close Iteration Test"
  git -C "$TMP_ROOT/main" config user.email "close-iteration@example.test"
  printf "root\n" >"$TMP_ROOT/main/README.md"
  git -C "$TMP_ROOT/main" add README.md
  git -C "$TMP_ROOT/main" commit -m "initial main" >/dev/null
  git -C "$TMP_ROOT/main" branch -M main
  git -C "$TMP_ROOT/main" push -u origin main >/dev/null 2>&1
}

make_feature_worktree() {
  local branch="$1"
  git -C "$TMP_ROOT/main" worktree add "$TMP_ROOT/feature" -b "$branch" >/dev/null
  git -C "$TMP_ROOT/feature" config user.name "Close Iteration Test"
  git -C "$TMP_ROOT/feature" config user.email "close-iteration@example.test"
}

write_change_docs() {
  local change_id="$1"
  local change_dir="$TMP_ROOT/feature/docs/changes/${change_id}-test-change"
  mkdir -p "$change_dir/prd" "$change_dir/superpowers/specs" "$change_dir/superpowers/plans" "$change_dir/superpowers/reviews"
  printf "# Change %s\n" "$change_id" >"$change_dir/README.md"
  printf "# PRD %s\n" "$change_id" >"$change_dir/prd/iteration-prd.md"
  printf "# Spec %s\n" "$change_id" >"$change_dir/superpowers/specs/test.md"
  printf "# Plan %s\n" "$change_id" >"$change_dir/superpowers/plans/test.md"
  printf "# Review %s\n" "$change_id" >"$change_dir/superpowers/reviews/test.md"
  mkdir -p "$TMP_ROOT/feature/docs"
  printf "Change %s\n" "$change_id" >"$TMP_ROOT/feature/docs/README.md"
  printf "Change %s\n" "$change_id" >"$TMP_ROOT/feature/AGENTS.md"
}

run_close() {
  local cwd="$1"
  local expected="$2"
  set +e
  local output
  output="$(cd "$cwd" && PWC_CLOSE_ITERATION_VALIDATE_CMD=true "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -eq "$expected" ]] || {
    echo "$output" >&2
    fail "expected status $expected but got $status"
  }
  printf "%s" "$output"
}

test_rejects_invalid_branch() {
  make_repo
  make_feature_worktree "feature/not-closeable"
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "preflight_feature"
  assert_contains "$output" "codex/<四位 Change ID>-<slug>"
}

test_rejects_untracked_files_except_codegraph() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  mkdir -p "$TMP_ROOT/feature/.codegraph"
  printf "index\n" >"$TMP_ROOT/feature/.codegraph/cache"
  printf "unexpected\n" >"$TMP_ROOT/feature/untracked.txt"
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "preflight_feature"
  assert_contains "$output" "untracked.txt"
}

test_rejects_main_not_equal_origin_main() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  printf "local main only\n" >"$TMP_ROOT/main/local-main.txt"
  git -C "$TMP_ROOT/main" add local-main.txt
  git -C "$TMP_ROOT/main" commit -m "local main ahead" >/dev/null
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "preflight_main"
  assert_contains "$output" "main"
  assert_contains "$output" "origin/main"
}

test_rejects_missing_change_docs() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "check_docs"
  assert_contains "$output" "docs/changes/0006-"
}

test_rejects_invalid_branch
test_rejects_untracked_files_except_codegraph
test_rejects_main_not_equal_origin_main
test_rejects_missing_change_docs

echo "close-iteration preflight tests passed"
```

- [x] **Step 2: Run the test and confirm it fails because the script is missing**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected: `FAIL` caused by `scripts/close-iteration.sh` not existing or not executable.

- [x] **Step 3: Implement the minimal script with preflight and docs gates**

Create `scripts/close-iteration.sh` with executable mode. The first implementation should stop after docs gate with a clear success line so preflight tests can pass.

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

stage="init"
feature_branch=""
change_id=""
feature_root=""
main_root=""

fail() {
  local failing_stage="$1"
  local message="$2"
  echo "[$failing_stage] $message" >&2
  exit 1
}

log_stage() {
  stage="$1"
  echo "==> $stage"
}

git_root() {
  git rev-parse --show-toplevel 2>/dev/null || fail "$stage" "当前目录不是 Git worktree。"
}

parse_context() {
  log_stage "preflight_feature"
  feature_root="$(git_root)"
  feature_branch="$(git -C "$feature_root" branch --show-current)"
  [[ "$feature_branch" =~ ^codex/([0-9]{4})-.+ ]] || fail "$stage" "当前分支必须匹配 codex/<四位 Change ID>-<slug>，实际为：$feature_branch"
  change_id="${BASH_REMATCH[1]}"
}

find_main_worktree() {
  local current_path=""
  local current_branch=""
  while IFS= read -r line; do
    case "$line" in
      worktree\ *) current_path="${line#worktree }" ;;
      branch\ refs/heads/*)
        current_branch="${line#branch refs/heads/}"
        if [[ "$current_branch" == "main" ]]; then
          printf "%s" "$current_path"
          return 0
        fi
        ;;
    esac
  done < <(git -C "$feature_root" worktree list --porcelain)
  return 1
}

ensure_feature_status() {
  log_stage "preflight_feature"
  local status_line path
  while IFS= read -r status_line; do
    [[ -z "$status_line" ]] && continue
    if [[ "$status_line" == "?? "* ]]; then
      path="${status_line#?? }"
      [[ "$path" == ".codegraph/" || "$path" == .codegraph/* ]] && continue
      fail "$stage" "存在未跟踪文件，脚本不会自动添加：$path"
    fi
  done < <(git -C "$feature_root" status --porcelain=v1)
}

ensure_main_ready() {
  log_stage "preflight_main"
  main_root="$(find_main_worktree)" || fail "$stage" "找不到 main worktree。"
  git -C "$main_root" fetch origin main >/dev/null
  local main_head origin_head
  main_head="$(git -C "$main_root" rev-parse main)"
  origin_head="$(git -C "$main_root" rev-parse origin/main)"
  [[ "$main_head" == "$origin_head" ]] || fail "$stage" "本地 main 必须等于 origin/main。"
  [[ -z "$(git -C "$main_root" status --porcelain=v1)" ]] || fail "$stage" "main worktree 必须干净。"
}

ensure_change_docs() {
  log_stage "check_docs"
  local change_dir
  shopt -s nullglob
  local matches=("$feature_root"/docs/changes/"$change_id"-*)
  shopt -u nullglob
  [[ "${#matches[@]}" -eq 1 ]] || fail "$stage" "必须存在唯一 docs/changes/${change_id}-* 目录。"
  change_dir="${matches[0]}"
  [[ -f "$change_dir/README.md" ]] || fail "$stage" "缺少 $change_dir/README.md"
  [[ -f "$change_dir/prd/iteration-prd.md" ]] || fail "$stage" "缺少 $change_dir/prd/iteration-prd.md"
  compgen -G "$change_dir/superpowers/specs/*.md" >/dev/null || fail "$stage" "缺少 spec 文件。"
  compgen -G "$change_dir/superpowers/plans/*.md" >/dev/null || fail "$stage" "缺少 plan 文件。"
  compgen -G "$change_dir/superpowers/reviews/*.md" >/dev/null || fail "$stage" "缺少 review 文件。"
  grep -q "$change_id" "$feature_root/docs/README.md" || fail "$stage" "docs/README.md 未引用 $change_id。"
  grep -q "$change_id" "$feature_root/AGENTS.md" || fail "$stage" "AGENTS.md 未引用 $change_id。"
}

main() {
  parse_context
  ensure_feature_status
  ensure_main_ready
  ensure_change_docs
  echo "preflight complete for change $change_id"
}

main "$@"
```

- [x] **Step 4: Make the script executable**

Run:

```bash
chmod +x scripts/close-iteration.sh scripts/close-iteration.test.sh
```

Expected: no output.

- [x] **Step 5: Run preflight tests**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected:

```text
close-iteration preflight tests passed
```

- [x] **Step 6: Commit Task 1**

Run:

```bash
git add scripts/close-iteration.sh scripts/close-iteration.test.sh
git commit -m "test: cover close iteration preflight gates"
```

### Task 2: Successful Closeout Path

**Files:**
- Modify: `scripts/close-iteration.sh`
- Modify: `scripts/close-iteration.test.sh`

**Interfaces:**
- Consumes: Task 1 script functions and test helpers.
- Produces: `run_validation(root)`, `commit_feature()`, `push_feature()`, `merge_main()`, `push_main()`, `cleanup_local_feature()`, `summary()`.

- [x] **Step 1: Add the full success-path test**

Append this test before the final `echo` in `scripts/close-iteration.test.sh`, and call it after the preflight tests:

```bash
test_successful_closeout_pushes_main_and_cleans_local_feature() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local output
  output="$(run_close "$TMP_ROOT/feature" 0)"
  assert_contains "$output" "push_main"
  assert_contains "$output" "cleanup_local_feature"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" == "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" ]] || fail "main and origin/main should match"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "missing merge commit"
  git -C "$TMP_ROOT/main" ls-tree -r --name-only origin/main | grep -q "feature.txt" || fail "feature file was not pushed to origin/main"
  [[ ! -d "$TMP_ROOT/feature" ]] || fail "feature worktree should be removed"
  git -C "$TMP_ROOT/main" show-ref --verify --quiet refs/heads/codex/0006-test-change && fail "local feature branch should be deleted"
  git -C "$TMP_ROOT/main" ls-remote --heads origin codex/0006-test-change | grep -q "codex/0006-test-change" || fail "remote feature branch should be retained"
}
```

Call order:

```bash
test_rejects_invalid_branch
test_rejects_untracked_files_except_codegraph
test_rejects_main_not_equal_origin_main
test_rejects_missing_change_docs
test_successful_closeout_pushes_main_and_cleans_local_feature
```

- [x] **Step 2: Run test and verify the new success test fails**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected: failure because `push_main` and cleanup are not implemented yet.

- [x] **Step 3: Add validation, feature commit/push, merge, push, cleanup**

Extend `scripts/close-iteration.sh` with these functions and call them after `ensure_change_docs`:

```bash
run_validation() {
  local root="$1"
  if [[ -n "${PWC_CLOSE_ITERATION_VALIDATE_CMD:-}" ]]; then
    (cd "$root" && bash -c "$PWC_CLOSE_ITERATION_VALIDATE_CMD")
    return
  fi
  git -C "$root" diff --check
  (cd "$root" && npm run test --workspaces --if-present)
  (cd "$root" && npm run build --workspace apps/desktop)
  (cd "$root" && cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check)
  (cd "$root" && cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml)
  (cd "$root" && npm run tauri -- build)
}

validate_feature() {
  log_stage "validate_feature"
  run_validation "$feature_root" || fail "$stage" "feature 验证失败。"
}

commit_feature() {
  log_stage "commit_feature"
  git -C "$feature_root" add -u
  if git -C "$feature_root" diff --cached --quiet; then
    feature_commit="skipped"
    echo "没有 staged 变更，跳过 feature commit。"
    return
  fi
  git -C "$feature_root" commit -m "chore: close change $change_id"
  feature_commit="$(git -C "$feature_root" rev-parse --short HEAD)"
}

push_feature() {
  log_stage "push_feature"
  git -C "$feature_root" push -u origin "$feature_branch"
}

merge_main() {
  log_stage "merge_main"
  main_before_merge="$(git -C "$main_root" rev-parse HEAD)"
  git -C "$main_root" merge --no-ff "$feature_branch" -m "merge: bring change $change_id into main" || fail "$stage" "main 合并失败，请在 main worktree 处理冲突。"
  main_merge_commit="$(git -C "$main_root" rev-parse --short HEAD)"
}

validate_main() {
  log_stage "validate_main"
  run_validation "$main_root" || fail "$stage" "main 验证失败。"
}

push_main() {
  log_stage "push_main"
  git -C "$main_root" push origin main
}

cleanup_local_feature() {
  log_stage "cleanup_local_feature"
  git -C "$main_root" worktree remove "$feature_root"
  git -C "$main_root" branch -d "$feature_branch"
}

summary() {
  echo "close iteration complete"
  echo "change_id=$change_id"
  echo "feature_branch=$feature_branch"
  echo "feature_commit=${feature_commit:-unknown}"
  echo "main_merge_commit=${main_merge_commit:-unknown}"
}
```

Update `main()`:

```bash
main() {
  parse_context
  ensure_feature_status
  ensure_main_ready
  ensure_change_docs
  validate_feature
  commit_feature
  push_feature
  merge_main
  validate_main
  push_main
  cleanup_local_feature
  summary
}
```

- [x] **Step 4: Run full shell test**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected:

```text
close-iteration preflight tests passed
```

Rename the final echo to:

```bash
echo "close-iteration tests passed"
```

Then rerun and expect:

```text
close-iteration tests passed
```

- [x] **Step 5: Commit Task 2**

Run:

```bash
git add scripts/close-iteration.sh scripts/close-iteration.test.sh
git commit -m "feat: close iteration through main push"
```

### Task 3: Main Validation Failure Rollback

**Files:**
- Modify: `scripts/close-iteration.sh`
- Modify: `scripts/close-iteration.test.sh`

**Interfaces:**
- Consumes: `main_before_merge` from `merge_main()`.
- Produces: `rollback_main_merge()` used only when `validate_main` fails after a successful merge.

- [x] **Step 1: Add failing rollback test**

Append this test before the final echo and call it after the success-path test:

```bash
test_main_validation_failure_rolls_back_local_main_only() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local main_before
  main_before="$(git -C "$TMP_ROOT/main" rev-parse main)"
  cat >"$TMP_ROOT/validate-main-fails.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$(pwd)" in
  */main) exit 7 ;;
  *) exit 0 ;;
esac
SH
  chmod +x "$TMP_ROOT/validate-main-fails.sh"
  set +e
  local output
  output="$(cd "$TMP_ROOT/feature" && PWC_CLOSE_ITERATION_VALIDATE_CMD="$TMP_ROOT/validate-main-fails.sh" "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail on main validation"
  assert_contains "$output" "validate_main"
  assert_contains "$output" "rollback"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" == "$main_before" ]] || fail "local main should roll back to pre-merge commit"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$main_before" ]] || fail "origin/main should remain unchanged"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
  git -C "$TMP_ROOT/main" ls-remote --heads origin codex/0006-test-change | grep -q "codex/0006-test-change" || fail "remote feature branch should remain"
}
```

- [x] **Step 2: Run test and verify rollback test fails**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected: failure because `validate_main` exits without rolling back.

- [x] **Step 3: Implement rollback on main validation failure**

Add this function:

```bash
rollback_main_merge() {
  log_stage "rollback_main_merge"
  if [[ -n "${main_before_merge:-}" ]]; then
    git -C "$main_root" reset --merge "$main_before_merge"
    echo "已回滚本地 main 到合并前提交：$main_before_merge"
  fi
}
```

Replace `validate_main()` with:

```bash
validate_main() {
  log_stage "validate_main"
  if ! run_validation "$main_root"; then
    rollback_main_merge
    fail "$stage" "main 验证失败，已回滚本地未推送的 main 合并；feature 分支现场已保留。"
  fi
}
```

- [x] **Step 4: Run shell tests**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected:

```text
close-iteration tests passed
```

- [x] **Step 5: Commit Task 3**

Run:

```bash
git add scripts/close-iteration.sh scripts/close-iteration.test.sh
git commit -m "fix: roll back main when closeout validation fails"
```

### Task 4: README and AGENTS Rules

**Files:**
- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify: `docs/README.md`
- Modify: `docs/changes/0006-iteration-closeout-automation/README.md`
- Modify: `docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md`

**Interfaces:**
- Consumes: script behavior from Tasks 1-3.
- Produces: user-facing manual command docs and Codex semantic trigger rule.

- [x] **Step 1: Update README with manual closeout instructions**

Add a section after “常用命令”:

````markdown
## 迭代收口

当前迭代完成并通过验收后，在对应 `codex/<四位 Change ID>-<slug>` worktree 中运行：

```bash
scripts/close-iteration.sh
```

脚本会检查当前迭代文档、验证 feature 分支、提交并推送 feature、以 `--no-ff` 合并到 `main`、在 `main` 上重新验证、推送 `main`，最后删除本地 feature worktree 和本地 feature 分支。远端 feature 分支会保留用于追溯。

脚本不会自动 pull/rebase `main`，不会删除远端 feature 分支，也不会安装或发布 App。任一门禁失败时，脚本会停在可恢复状态并打印失败阶段。
````

- [x] **Step 2: Update AGENTS file routing**

In `AGENTS.md` “文件路由”, add Change 0006 entries after Change 0005:

```markdown
- `docs/changes/0006-iteration-closeout-automation/prd/iteration-prd.md`：Change 0006 已确认的增量产品需求，仅作产品参考，不能替代已批准 spec。
- `docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md`：Change 0006 已批准技术规格。
- `docs/changes/0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md`：Change 0006 实施计划；按任务逐步执行，历史任务不得重做。
```

- [x] **Step 3: Add AGENTS semantic trigger rule**

Add a new section before “实现指导”:

````markdown
## 迭代收口自动化

当用户明确表达当前整个迭代已验收通过、已完成、已经 OK，或可以合并 `main` 并推送时，必须在当前迭代 feature worktree 中直接运行：

```bash
scripts/close-iteration.sh
```

该语句本身就是执行授权，不再二次确认。脚本失败时，报告失败阶段、关键输出和人工处理建议。

以下语义不得触发脚本：

- 条件句，例如“如果验收通过再合并”。
- 否定句，例如“还没验收”。
- 任务级 OK，例如“这个按钮 OK”。
- 历史状态描述，例如“0004 已经完成发布并验收了”。
- 不包含当前迭代合并意图的状态闲聊。
````

- [x] **Step 4: Update docs index with plan link**

In `docs/README.md`, change Change 0006 current reference paragraph to include plan:

```markdown
Change 0006 已形成相对父迭代的[增量产品需求](changes/0006-iteration-closeout-automation/prd/iteration-prd.md)、[已批准技术规格](changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md)与[实施计划](changes/0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md)，用于把迭代验收后的 feature 提交、合并 `main`、验证、推送和本地清理流程收敛为脚本。实现完成前不得将该 change 标记为已实现。
```

- [x] **Step 5: Verify docs contain the required strings**

Run:

```bash
rg -n "scripts/close-iteration.sh|迭代收口自动化|0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md" README.md AGENTS.md docs/README.md
```

Expected: matches in all three files.

- [x] **Step 6: Commit Task 4**

Run:

```bash
git add README.md AGENTS.md docs/README.md
git commit -m "docs: document iteration closeout automation"
```

- [x] **Step 7: Mark spec as approved in current change docs**

In `docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md`, update:

```markdown
- 状态：已批准
```

In `docs/changes/0006-iteration-closeout-automation/README.md`, update:

```markdown
- 状态：技术规格已批准，实施进行中
```

Commit the status sync if it was not included in Step 6:

```bash
git add docs/changes/0006-iteration-closeout-automation/README.md docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md
git commit -m "docs: mark change 0006 spec approved"
```

### Task 5: Final Verification and Acceptance Review

**Files:**
- Create: `docs/changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md`
- Modify: `docs/changes/0006-iteration-closeout-automation/README.md`

**Interfaces:**
- Consumes: completed script, tests, README, AGENTS, docs index.
- Produces: acceptance review record and updated change README status.

- [x] **Step 1: Run script syntax checks**

Run:

```bash
bash -n scripts/close-iteration.sh
bash -n scripts/close-iteration.test.sh
```

Expected: both commands exit 0.

- [x] **Step 2: Run shell test suite**

Run:

```bash
bash scripts/close-iteration.test.sh
```

Expected:

```text
close-iteration tests passed
```

- [x] **Step 3: Run repository diff check**

Run:

```bash
git diff --check
```

Expected: no output and exit 0.

- [x] **Step 4: Confirm app code was not touched**

Run:

```bash
git diff --name-only main...HEAD
```

Expected names are limited to:

```text
AGENTS.md
README.md
docs/README.md
docs/changes/0006-iteration-closeout-automation/README.md
docs/changes/0006-iteration-closeout-automation/prd/iteration-prd.md
docs/changes/0006-iteration-closeout-automation/superpowers/plans/iteration-closeout-automation.md
docs/changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md
docs/changes/0006-iteration-closeout-automation/superpowers/specs/iteration-closeout-automation.md
scripts/close-iteration.sh
scripts/close-iteration.test.sh
```

- [x] **Step 5: Write acceptance review**

Create `docs/changes/0006-iteration-closeout-automation/superpowers/reviews/iteration-closeout-automation-acceptance.md`:

```markdown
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
```

- [x] **Step 6: Update Change README status**

In `docs/changes/0006-iteration-closeout-automation/README.md`, update status and SDD links:

```markdown
- 状态：实现完成，待用户验收
```

Add the plan and review links under “当前 SDD 产物”:

```markdown
- [迭代收口自动化实施计划](superpowers/plans/iteration-closeout-automation.md)
- [迭代收口自动化验收记录](superpowers/reviews/iteration-closeout-automation-acceptance.md)
```

- [x] **Step 7: Commit Task 5**

Run:

```bash
git add docs/changes/0006-iteration-closeout-automation README.md AGENTS.md docs/README.md scripts/close-iteration.sh scripts/close-iteration.test.sh
git commit -m "docs: record change 0006 verification"
```

- [x] **Step 8: Report ready for user acceptance**

Report:

```text
0006 实现完成，等待你验收。已验证：bash -n、shell 测试、git diff --check、变更文件范围检查。
```
