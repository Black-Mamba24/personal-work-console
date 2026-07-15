#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_UNDER_TEST="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/close-iteration.sh"
TMP_ROOT=""

cleanup_tmp_root() {
  if [[ -n "$TMP_ROOT" && -d "$TMP_ROOT" ]]; then
    rm -rf "$TMP_ROOT"
  fi
  TMP_ROOT=""
}

trap cleanup_tmp_root EXIT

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
  cleanup_tmp_root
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
  local change_name="${change_id}-test-change"
  local change_dir="$TMP_ROOT/feature/docs/changes/$change_name"
  mkdir -p "$change_dir/prd" "$change_dir/superpowers/specs" "$change_dir/superpowers/plans" "$change_dir/superpowers/reviews"
  printf "# Change %s\n" "$change_id" >"$change_dir/README.md"
  printf "# PRD %s\n" "$change_id" >"$change_dir/prd/iteration-prd.md"
  printf "# Spec %s\n" "$change_id" >"$change_dir/superpowers/specs/test.md"
  printf "# Plan %s\n" "$change_id" >"$change_dir/superpowers/plans/test.md"
  printf "# Review %s\n" "$change_id" >"$change_dir/superpowers/reviews/test.md"
  mkdir -p "$TMP_ROOT/feature/docs"
  printf '%s\n' \
    "[PRD](changes/$change_name/prd/iteration-prd.md)" \
    "[Spec](changes/$change_name/superpowers/specs/test.md)" \
    "[Plan](changes/$change_name/superpowers/plans/test.md)" \
    "[Review](changes/$change_name/superpowers/reviews/test.md)" \
    >"$TMP_ROOT/feature/docs/README.md"
  printf '%s\n' \
    "docs/changes/$change_name/prd/iteration-prd.md" \
    "docs/changes/$change_name/superpowers/specs/test.md" \
    "docs/changes/$change_name/superpowers/plans/test.md" \
    "docs/changes/$change_name/superpowers/reviews/test.md" \
    >"$TMP_ROOT/feature/AGENTS.md"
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

test_rejects_missing_agents_review_route() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf '%s\n' \
    "docs/changes/0006-test-change/prd/iteration-prd.md" \
    "docs/changes/0006-test-change/superpowers/specs/test.md" \
    "docs/changes/0006-test-change/superpowers/plans/test.md" \
    >"$TMP_ROOT/feature/AGENTS.md"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "check_docs"
  assert_contains "$output" "AGENTS.md"
  assert_contains "$output" "superpowers/reviews/test.md"
}

test_rejects_missing_docs_readme_review_route() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf '%s\n' \
    "[PRD](changes/0006-test-change/prd/iteration-prd.md)" \
    "[Spec](changes/0006-test-change/superpowers/specs/test.md)" \
    "[Plan](changes/0006-test-change/superpowers/plans/test.md)" \
    >"$TMP_ROOT/feature/docs/README.md"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "check_docs"
  assert_contains "$output" "docs/README.md"
  assert_contains "$output" "superpowers/reviews/test.md"
}

test_custom_validation_still_rejects_staged_trailing_whitespace() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "trailing whitespace   \n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local feature_before output
  feature_before="$(git -C "$TMP_ROOT/feature" rev-parse HEAD)"
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "validate_feature"
  assert_contains "$output" "trailing whitespace"
  [[ "$(git -C "$TMP_ROOT/feature" rev-parse HEAD)" == "$feature_before" ]] || fail "feature validation failure must not commit"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain after feature validation failure"
}

test_default_validation_stops_at_first_failure() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local bin_dir validation_log main_before output status
  bin_dir="$TMP_ROOT/default-validation-bin"
  validation_log="$TMP_ROOT/default-validation.log"
  main_before="$(git -C "$TMP_ROOT/main" rev-parse HEAD)"
  mkdir -p "$bin_dir"
  cat >"$bin_dir/npm" <<'SH'
#!/usr/bin/env bash
printf 'npm:%s\n' "$*" >>"$PWC_TEST_VALIDATION_LOG"
case "$*" in
  "run test --workspaces --if-present") exit 0 ;;
  "run build --workspace apps/desktop") exit 17 ;;
  "run tauri -- build") exit 0 ;;
  *) exit 99 ;;
esac
SH
  cat >"$bin_dir/cargo" <<'SH'
#!/usr/bin/env bash
printf 'cargo:%s\n' "$*" >>"$PWC_TEST_VALIDATION_LOG"
exit 0
SH
  chmod +x "$bin_dir/npm" "$bin_dir/cargo"
  set +e
  output="$(cd "$TMP_ROOT/feature" && env -u PWC_CLOSE_ITERATION_VALIDATE_CMD PATH="$bin_dir:$PATH" PWC_TEST_VALIDATION_LOG="$validation_log" "$SCRIPT_UNDER_TEST" 2>&1)"
  status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "default validation must fail when npm build fails"
  assert_contains "$output" "validate_feature"
  grep -Fqx "npm:run test --workspaces --if-present" "$validation_log" || fail "default validation should run npm test first"
  grep -Fqx "npm:run build --workspace apps/desktop" "$validation_log" || fail "default validation should run npm build"
  ! grep -q '^cargo:' "$validation_log" || fail "default validation must stop before cargo"
  ! grep -Fq "npm:run tauri -- build" "$validation_log" || fail "default validation must stop before tauri build"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse HEAD)" == "$main_before" ]] || fail "failed default validation must not merge main"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$main_before" ]] || fail "failed default validation must not push main"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain after default validation failure"
}

test_reports_preflight_when_origin_main_state_read_fails() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  local bin_dir real_git output status
  bin_dir="$TMP_ROOT/git-wrapper-bin"
  real_git="$(command -v git)"
  mkdir -p "$bin_dir"
  cat >"$bin_dir/git" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == "-C" && "${3:-}" == "rev-parse" && "${4:-}" == "origin/main" ]]; then
  echo "forced origin/main state-read failure" >&2
  exit 86
fi
exec "$PWC_REAL_GIT" "$@"
SH
  chmod +x "$bin_dir/git"
  set +e
  output="$(cd "$TMP_ROOT/feature" && PATH="$bin_dir:$PATH" PWC_CLOSE_ITERATION_VALIDATE_CMD=true PWC_REAL_GIT="$real_git" "$SCRIPT_UNDER_TEST" 2>&1)"
  status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail when reading origin/main fails"
  assert_contains "$output" "[preflight_main]"
  assert_contains "$output" "无法读取 origin/main"
}

test_reports_preflight_when_main_worktree_list_read_fails() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  local bin_dir real_git output status
  bin_dir="$TMP_ROOT/git-wrapper-bin"
  real_git="$(command -v git)"
  mkdir -p "$bin_dir"
  cat >"$bin_dir/git" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == "-C" && "${3:-}" == "worktree" && "${4:-}" == "list" && "${5:-}" == "--porcelain" ]]; then
  echo "forced main worktree list read failure" >&2
  exit 87
fi
exec "$PWC_REAL_GIT" "$@"
SH
  chmod +x "$bin_dir/git"
  set +e
  output="$(cd "$TMP_ROOT/feature" && PATH="$bin_dir:$PATH" PWC_CLOSE_ITERATION_VALIDATE_CMD=true PWC_REAL_GIT="$real_git" "$SCRIPT_UNDER_TEST" 2>&1)"
  status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail when listing worktrees fails"
  assert_contains "$output" "[preflight_main]"
  assert_contains "$output" "无法读取 main worktree 列表"
}

test_reports_commit_feature_when_staged_diff_read_fails() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  local bin_dir real_git output status
  bin_dir="$TMP_ROOT/git-wrapper-bin"
  real_git="$(command -v git)"
  mkdir -p "$bin_dir"
  cat >"$bin_dir/git" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == "-C" && "${3:-}" == "diff" && "${4:-}" == "--cached" && "${5:-}" == "--quiet" ]]; then
  echo "forced staged diff read failure" >&2
  exit 88
fi
exec "$PWC_REAL_GIT" "$@"
SH
  chmod +x "$bin_dir/git"
  set +e
  output="$(cd "$TMP_ROOT/feature" && PATH="$bin_dir:$PATH" PWC_CLOSE_ITERATION_VALIDATE_CMD=true PWC_REAL_GIT="$real_git" "$SCRIPT_UNDER_TEST" 2>&1)"
  status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail when reading staged diff fails"
  assert_contains "$output" "[commit_feature]"
  assert_contains "$output" "无法读取 staged diff 状态"
}

test_successful_closeout_pushes_main_and_cleans_local_feature() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  mkdir -p "$TMP_ROOT/feature/.codegraph"
  printf "index\n" >"$TMP_ROOT/feature/.codegraph/cache"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local output
  output="$(run_close "$TMP_ROOT/feature" 0)"
  assert_contains "$output" "push_main"
  assert_contains "$output" "cleanup_local_feature"
  assert_contains "$output" "main_push_result=pushed"
  assert_contains "$output" "cleanup_result=worktree_removed_and_branch_deleted"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" == "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" ]] || fail "main and origin/main should match"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "missing merge commit"
  git -C "$TMP_ROOT/main" ls-tree -r --name-only origin/main | grep -q "feature.txt" || fail "feature file was not pushed to origin/main"
  [[ ! -d "$TMP_ROOT/feature" ]] || fail "feature worktree should be removed"
  git -C "$TMP_ROOT/main" show-ref --verify --quiet refs/heads/codex/0006-test-change && fail "local feature branch should be deleted"
  git -C "$TMP_ROOT/main" ls-remote --heads origin codex/0006-test-change | grep -q "codex/0006-test-change" || fail "remote feature branch should be retained"
}

test_push_main_uses_validated_merge_commit_sha() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local bin_dir real_git output status pushed_ref pushed_sha
  bin_dir="$TMP_ROOT/git-wrapper-bin"
  real_git="$(command -v git)"
  mkdir -p "$bin_dir"
  cat >"$bin_dir/git" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == "-C" && "${3:-}" == "push" && "${4:-}" == "origin" && ( "${5:-}" == "main" || "${5:-}" == *":refs/heads/main" ) ]]; then
  printf '%s' "$5" >"$PWC_TEST_ROOT/observed-main-push-ref"
  if [[ ! -e "$PWC_TEST_ROOT/main-advanced-during-push" ]]; then
    touch "$PWC_TEST_ROOT/main-advanced-during-push"
    printf 'concurrent local main\n' >"$2/concurrent-main.txt"
    "$PWC_REAL_GIT" -C "$2" add concurrent-main.txt
    "$PWC_REAL_GIT" -C "$2" commit -m "concurrent local main" >/dev/null
  fi
fi
exec "$PWC_REAL_GIT" "$@"
SH
  chmod +x "$bin_dir/git"
  set +e
  output="$(cd "$TMP_ROOT/feature" && PATH="$bin_dir:$PATH" PWC_CLOSE_ITERATION_VALIDATE_CMD=true PWC_REAL_GIT="$real_git" PWC_TEST_ROOT="$TMP_ROOT" "$SCRIPT_UNDER_TEST" 2>&1)"
  status=$?
  set -e
  [[ "$status" -eq 0 ]] || {
    echo "$output" >&2
    fail "closeout should succeed when local main advances during the main push command"
  }
  assert_contains "$output" "main_push_result=pushed"
  pushed_ref="$(cat "$TMP_ROOT/observed-main-push-ref")"
  [[ "$pushed_ref" == *":refs/heads/main" ]] || fail "main push must use an explicit destination ref"
  pushed_sha="${pushed_ref%%:*}"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$pushed_sha" ]] || fail "origin/main must receive the captured merge commit"
  git -C "$TMP_ROOT/main" log --oneline -1 origin/main | grep -q "merge: bring change 0006 into main" || fail "origin/main must not receive the later local main commit"
  git -C "$TMP_ROOT/main" log --oneline -1 main | grep -q "concurrent local main" || fail "test must advance local main before push"
}

test_refuses_cleanup_when_feature_becomes_dirty_after_push() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  cat >"$TMP_ROOT/main/.git/hooks/pre-push" <<SH
#!/usr/bin/env bash
while read -r local_ref _remote_ref _local_sha _remote_sha; do
  if [[ "\$local_ref" == "refs/heads/codex/0006-test-change" ]]; then
    printf "dirty after feature push\n" >"$TMP_ROOT/feature/feature.txt"
  fi
done
SH
  chmod +x "$TMP_ROOT/main/.git/hooks/pre-push"
  local output
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "cleanup_local_feature"
  assert_contains "$output" "人工"
  [[ -d "$TMP_ROOT/feature" ]] || fail "dirty feature worktree must be preserved"
  grep -q "dirty after feature push" "$TMP_ROOT/feature/feature.txt" || fail "dirty tracked file must be preserved"
  git -C "$TMP_ROOT/main" show-ref --verify --quiet refs/heads/codex/0006-test-change || fail "local feature branch must be preserved"
}

test_refuses_merge_when_main_advances_during_feature_push() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local expected_main output
  expected_main="$(git -C "$TMP_ROOT/main" rev-parse HEAD)"
  cat >"$TMP_ROOT/main/.git/hooks/pre-push" <<SH
#!/usr/bin/env bash
while read -r local_ref _remote_ref _local_sha _remote_sha; do
  if [[ "\$local_ref" == "refs/heads/codex/0006-test-change" ]]; then
    printf "concurrent local main\n" >"$TMP_ROOT/main/concurrent-main.txt"
    unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
    git -C "$TMP_ROOT/main" add concurrent-main.txt
    git -C "$TMP_ROOT/main" commit -m "concurrent local main" >/dev/null
  fi
done
SH
  chmod +x "$TMP_ROOT/main/.git/hooks/pre-push"
  output="$(run_close "$TMP_ROOT/feature" 1)"
  assert_contains "$output" "merge_main"
  assert_contains "$output" "origin/main"
  assert_contains "$output" "人工"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "concurrent local main" || fail "concurrent local main commit should remain"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$expected_main" ]] || fail "concurrent local main commit must not be pushed"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain when main changes"
}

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
  assert_contains "$output" "[validate_main] main 验证失败"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" == "$main_before" ]] || fail "local main should roll back to pre-merge commit"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$main_before" ]] || fail "origin/main should remain unchanged"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
  git -C "$TMP_ROOT/main" ls-remote --heads origin codex/0006-test-change | grep -q "codex/0006-test-change" || fail "remote feature branch should remain"
}

test_main_validation_failure_refuses_rollback_with_dirty_merge_path() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  cat >"$TMP_ROOT/validate-main-dirties-merge-path.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$(pwd)" in
  */main)
    printf "concurrent merge-path edit\n" >"$PWD/feature.txt"
    exit 7
    ;;
  *) exit 0 ;;
esac
SH
  chmod +x "$TMP_ROOT/validate-main-dirties-merge-path.sh"
  set +e
  local output
  output="$(cd "$TMP_ROOT/feature" && PWC_CLOSE_ITERATION_VALIDATE_CMD="$TMP_ROOT/validate-main-dirties-merge-path.sh" "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail on main validation"
  assert_contains "$output" "rollback_main_merge"
  assert_contains "$output" "手动"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "local main should remain at the merge commit"
  grep -q "concurrent merge-path edit" "$TMP_ROOT/main/feature.txt" || fail "dirty merge-path edit must be preserved"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
}

test_main_validation_failure_refuses_rollback_after_main_advances() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  local main_before
  main_before="$(git -C "$TMP_ROOT/main" rev-parse main)"
  cat >"$TMP_ROOT/validate-main-advances.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$(pwd)" in
  */main)
    printf "validation advanced main\n" >"$PWD/validation-advance.txt"
    git add validation-advance.txt
    git commit -m "validation advances main" >/dev/null
    exit 7
    ;;
  *) exit 0 ;;
esac
SH
  chmod +x "$TMP_ROOT/validate-main-advances.sh"
  set +e
  local output
  output="$(cd "$TMP_ROOT/feature" && PWC_CLOSE_ITERATION_VALIDATE_CMD="$TMP_ROOT/validate-main-advances.sh" "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail on main validation"
  assert_contains "$output" "rollback_main_merge"
  assert_contains "$output" "手动"
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" != "$main_before" ]] || fail "local main should remain at the advanced commit"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "validation advances main" || fail "advanced local main commit should remain"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" == "$main_before" ]] || fail "origin/main should remain unchanged"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
}

test_main_validation_failure_refuses_rollback_with_unrelated_dirty_path() {
  make_repo
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  printf "feature change\n" >"$TMP_ROOT/feature/feature.txt"
  git -C "$TMP_ROOT/feature" add feature.txt docs AGENTS.md
  cat >"$TMP_ROOT/validate-main-dirties-readme.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$(pwd)" in
  */main)
    printf "validation mutation\n" >>"$PWD/README.md"
    exit 7
    ;;
  *) exit 0 ;;
esac
SH
  chmod +x "$TMP_ROOT/validate-main-dirties-readme.sh"
  set +e
  local output
  output="$(cd "$TMP_ROOT/feature" && PWC_CLOSE_ITERATION_VALIDATE_CMD="$TMP_ROOT/validate-main-dirties-readme.sh" "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail on main validation"
  assert_contains "$output" "rollback_main_merge"
  assert_contains "$output" "手动"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "local main should remain at the merge commit"
  git -C "$TMP_ROOT/main" diff -- README.md | grep -q "validation mutation" || fail "unrelated README.md mutation should remain for manual recovery"
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" != "$(git -C "$TMP_ROOT/main" rev-parse main)" ]] || fail "origin/main should remain unchanged"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
}

test_main_validation_failure_refuses_rollback_with_untracked_overwrite_risk() {
  make_repo
  printf "tracked before merge\n" >"$TMP_ROOT/main/old.txt"
  git -C "$TMP_ROOT/main" add old.txt
  git -C "$TMP_ROOT/main" commit -m "add old file" >/dev/null
  git -C "$TMP_ROOT/main" push origin main >/dev/null 2>&1
  make_feature_worktree "codex/0006-test-change"
  write_change_docs "0006"
  git -C "$TMP_ROOT/feature" rm old.txt >/dev/null
  git -C "$TMP_ROOT/feature" add docs AGENTS.md
  cat >"$TMP_ROOT/validate-main-creates-untracked-old.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$(pwd)" in
  */main)
    printf "untracked validation content\n" >"$PWD/old.txt"
    exit 7
    ;;
  *) exit 0 ;;
esac
SH
  chmod +x "$TMP_ROOT/validate-main-creates-untracked-old.sh"
  set +e
  local output
  output="$(cd "$TMP_ROOT/feature" && PWC_CLOSE_ITERATION_VALIDATE_CMD="$TMP_ROOT/validate-main-creates-untracked-old.sh" "$SCRIPT_UNDER_TEST" 2>&1)"
  local status=$?
  set -e
  [[ "$status" -ne 0 ]] || fail "expected closeout to fail on main validation"
  assert_contains "$output" "rollback_main_merge"
  assert_contains "$output" "未跟踪"
  assert_contains "$output" "手动"
  [[ -f "$TMP_ROOT/main/old.txt" ]] || fail "untracked validation file should be preserved"
  grep -q "untracked validation content" "$TMP_ROOT/main/old.txt" || fail "untracked validation file should not be overwritten"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "local main should remain at the merge commit"
  [[ -d "$TMP_ROOT/feature" ]] || fail "feature worktree should remain for repair"
}

test_rejects_invalid_branch
test_rejects_untracked_files_except_codegraph
test_rejects_main_not_equal_origin_main
test_rejects_missing_change_docs
test_rejects_missing_agents_review_route
test_rejects_missing_docs_readme_review_route
test_custom_validation_still_rejects_staged_trailing_whitespace
test_default_validation_stops_at_first_failure
test_reports_preflight_when_origin_main_state_read_fails
test_reports_preflight_when_main_worktree_list_read_fails
test_reports_commit_feature_when_staged_diff_read_fails
test_successful_closeout_pushes_main_and_cleans_local_feature
test_push_main_uses_validated_merge_commit_sha
test_refuses_cleanup_when_feature_becomes_dirty_after_push
test_refuses_merge_when_main_advances_during_feature_push
test_main_validation_failure_rolls_back_local_main_only
test_main_validation_failure_refuses_rollback_with_dirty_merge_path
test_main_validation_failure_refuses_rollback_after_main_advances
test_main_validation_failure_refuses_rollback_with_unrelated_dirty_path
test_main_validation_failure_refuses_rollback_with_untracked_overwrite_risk

echo "close-iteration tests passed"
