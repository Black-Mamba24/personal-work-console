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
  git -C "$TMP_ROOT/main" fetch origin main >/dev/null
  [[ "$(git -C "$TMP_ROOT/main" rev-parse main)" == "$(git -C "$TMP_ROOT/main" rev-parse origin/main)" ]] || fail "main and origin/main should match"
  git -C "$TMP_ROOT/main" log --oneline -1 | grep -q "merge: bring change 0006 into main" || fail "missing merge commit"
  git -C "$TMP_ROOT/main" ls-tree -r --name-only origin/main | grep -q "feature.txt" || fail "feature file was not pushed to origin/main"
  [[ ! -d "$TMP_ROOT/feature" ]] || fail "feature worktree should be removed"
  git -C "$TMP_ROOT/main" show-ref --verify --quiet refs/heads/codex/0006-test-change && fail "local feature branch should be deleted"
  git -C "$TMP_ROOT/main" ls-remote --heads origin codex/0006-test-change | grep -q "codex/0006-test-change" || fail "remote feature branch should be retained"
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
  */main)
    printf "validation mutation\n" >"$PWD/feature.txt"
    exit 7
    ;;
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
test_successful_closeout_pushes_main_and_cleans_local_feature
test_main_validation_failure_rolls_back_local_main_only
test_main_validation_failure_refuses_rollback_after_main_advances
test_main_validation_failure_refuses_rollback_with_unrelated_dirty_path
test_main_validation_failure_refuses_rollback_with_untracked_overwrite_risk

echo "close-iteration tests passed"
