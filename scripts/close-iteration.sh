#!/usr/bin/env bash
set -Eeuo pipefail

stage="init"
feature_branch=""
change_id=""
feature_root=""
main_root=""
expected_main_head=""
main_merge_commit_full=""
main_push_result="not_attempted"
cleanup_result="not_attempted"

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

run_step() {
  local label="$1"
  shift
  "$@" || {
    echo "验证命令失败：$label" >&2
    return 1
  }
}

git_root() {
  git rev-parse --show-toplevel 2>/dev/null || fail "$stage" "当前目录不是 Git worktree。"
}

read_worktree_status() {
  git -C "$1" status --porcelain=v1 --untracked-files=all
}

parse_context() {
  log_stage "preflight_feature"
  feature_root="$(git_root)"
  feature_branch="$(git -C "$feature_root" branch --show-current)" || fail "$stage" "无法读取当前 feature 分支；请确认 HEAD 未分离后重试。"
  [[ "$feature_branch" =~ ^codex/([0-9]{4})-.+ ]] || fail "$stage" "当前分支必须匹配 codex/<四位 Change ID>-<slug>，实际为：$feature_branch"
  change_id="${BASH_REMATCH[1]}"
}

find_main_worktree() {
  local worktree_list current_path="" current_branch=""
  worktree_list="$(git -C "$feature_root" worktree list --porcelain)" || return 2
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
  done <<< "$worktree_list"
  return 1
}

ensure_feature_status() {
  log_stage "preflight_feature"
  local feature_status status_line path
  feature_status="$(read_worktree_status "$feature_root")" || fail "$stage" "无法读取 feature worktree 状态；请人工检查后重试。"
  while IFS= read -r status_line; do
    [[ -z "$status_line" ]] && continue
    if [[ "$status_line" == "?? "* ]]; then
      path="${status_line#?? }"
      [[ "$path" == ".codegraph/" || "$path" == .codegraph/* ]] && continue
      fail "$stage" "存在未跟踪文件，脚本不会自动添加：$path"
    fi
  done <<< "$feature_status"
}

ensure_main_ready() {
  log_stage "preflight_main"
  local main_worktree_status
  if main_root="$(find_main_worktree)"; then
    :
  else
    main_worktree_status=$?
    [[ "$main_worktree_status" -eq 1 ]] && fail "$stage" "找不到 main worktree。"
    fail "$stage" "无法读取 main worktree 列表；请人工执行 git worktree list --porcelain 检查 worktree 配置后重试。"
  fi
  git -C "$main_root" fetch origin main >/dev/null || fail "$stage" "无法 fetch origin/main；请手动检查网络与远端状态后重试。"
  local main_head origin_head main_status
  main_head="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "无法读取本地 main HEAD；请人工检查 main worktree 后重试。"
  origin_head="$(git -C "$main_root" rev-parse origin/main)" || fail "$stage" "无法读取 origin/main；请先检查 fetch 结果和远端引用后重试。"
  [[ "$main_head" == "$origin_head" ]] || fail "$stage" "本地 main 必须等于 origin/main。"
  main_status="$(read_worktree_status "$main_root")" || fail "$stage" "无法读取 main worktree 状态；请人工检查后重试。"
  [[ -z "$main_status" ]] || fail "$stage" "main worktree 必须干净。"
  expected_main_head="$main_head"
}

ensure_change_docs() {
  log_stage "check_docs"
  local change_dir formal_file agents_route docs_route
  shopt -s nullglob
  local matches=("$feature_root"/docs/changes/"$change_id"-*)
  [[ "${#matches[@]}" -eq 1 ]] || fail "$stage" "必须存在唯一 docs/changes/${change_id}-* 目录。"
  change_dir="${matches[0]}"
  local specs=("$change_dir"/superpowers/specs/*.md)
  local plans=("$change_dir"/superpowers/plans/*.md)
  local reviews=("$change_dir"/superpowers/reviews/*.md)
  shopt -u nullglob
  [[ -f "$change_dir/README.md" ]] || fail "$stage" "缺少 $change_dir/README.md"
  [[ -f "$change_dir/prd/iteration-prd.md" ]] || fail "$stage" "缺少 $change_dir/prd/iteration-prd.md"
  [[ "${#specs[@]}" -gt 0 ]] || fail "$stage" "缺少 spec 文件。"
  [[ "${#plans[@]}" -gt 0 ]] || fail "$stage" "缺少 plan 文件。"
  [[ "${#reviews[@]}" -gt 0 ]] || fail "$stage" "缺少 review 文件。"
  [[ -f "$feature_root/docs/README.md" ]] || fail "$stage" "缺少 docs/README.md。"
  [[ -f "$feature_root/AGENTS.md" ]] || fail "$stage" "缺少 AGENTS.md。"

  for formal_file in "$change_dir/prd/iteration-prd.md" "${specs[@]}" "${plans[@]}" "${reviews[@]}"; do
    agents_route="${formal_file#"$feature_root/"}"
    docs_route="${agents_route#docs/}"
    grep -Fq "$agents_route" "$feature_root/AGENTS.md" || fail "$stage" "AGENTS.md 未引用 ${agents_route}。"
    grep -Fq "$docs_route" "$feature_root/docs/README.md" || fail "$stage" "docs/README.md 未引用 ${docs_route}。"
  done
}

run_validation() {
  local root="$1"
  run_step "git diff --check" git -C "$root" diff --check || return
  run_step "git diff --cached --check" git -C "$root" diff --cached --check || return
  if [[ -n "${PWC_CLOSE_ITERATION_VALIDATE_CMD:-}" ]]; then
    run_step "PWC_CLOSE_ITERATION_VALIDATE_CMD" bash -c 'cd "$1" && bash -c "$2"' bash "$root" "$PWC_CLOSE_ITERATION_VALIDATE_CMD" || return
    return 0
  fi
  run_step "npm run test --workspaces --if-present" bash -c 'cd "$1" && shift && "$@"' bash "$root" npm run test --workspaces --if-present || return
  run_step "npm run build --workspace apps/desktop" bash -c 'cd "$1" && shift && "$@"' bash "$root" npm run build --workspace apps/desktop || return
  run_step "cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check" bash -c 'cd "$1" && shift && "$@"' bash "$root" cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check || return
  run_step "cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml" bash -c 'cd "$1" && shift && "$@"' bash "$root" cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml || return
  run_step "npm run tauri -- build" bash -c 'cd "$1" && shift && "$@"' bash "$root" npm run tauri -- build || return
}

validate_feature() {
  log_stage "validate_feature"
  git -C "$feature_root" diff --check "$expected_main_head..HEAD" -- || fail "$stage" "feature 已提交内容存在 whitespace 错误；请修复后重试。"
  run_validation "$feature_root" || fail "$stage" "feature 验证失败；请修复失败的验证步骤后重试。"
}

commit_feature() {
  log_stage "commit_feature"
  git -C "$feature_root" add -u || fail "$stage" "无法暂存 tracked 变更；请在 feature worktree 手动检查 index 后重试。"
  if git -C "$feature_root" diff --cached --quiet; then
    feature_commit="skipped"
    echo "没有 staged 变更，跳过 feature commit。"
    return
  else
    local staged_diff_status=$?
    [[ "$staged_diff_status" -eq 1 ]] || fail "$stage" "无法读取 staged diff 状态；请人工执行 git diff --cached --quiet 检查 index 后重试。"
  fi
  git -C "$feature_root" commit -m "chore: close change $change_id" || fail "$stage" "feature 提交失败；请保留当前 worktree，手动检查 commit hook 与 index 后重试。"
  feature_commit="$(git -C "$feature_root" rev-parse --short HEAD)" || fail "$stage" "无法读取 feature commit；请手动检查分支状态。"
}

push_feature() {
  log_stage "push_feature"
  git -C "$feature_root" push -u origin "$feature_branch" || fail "$stage" "feature push 失败；请保留当前 worktree，手动检查远端分支后重试。"
}

merge_main() {
  log_stage "merge_main"
  git -C "$main_root" fetch origin main >/dev/null || fail "$stage" "merge 前无法 fetch origin/main；请手动检查网络与远端状态。"
  local current_main origin_main main_status
  current_main="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "无法读取 merge 前本地 main HEAD；请人工检查 main worktree 后重试。"
  origin_main="$(git -C "$main_root" rev-parse origin/main)" || fail "$stage" "无法读取 merge 前 origin/main；请先检查 fetch 结果和远端引用后重试。"
  [[ "$current_main" == "$expected_main_head" && "$origin_main" == "$expected_main_head" ]] || fail "$stage" "merge 前 main 已变化：本地 main 和 origin/main 必须仍等于预检提交 ${expected_main_head}；请人工同步后重试。"
  main_status="$(read_worktree_status "$main_root")" || fail "$stage" "merge 前无法读取 main worktree 状态；请人工检查后重试。"
  [[ -z "$main_status" ]] || fail "$stage" "merge 前 main worktree 不再干净；请人工处理后重试。"
  main_before_merge="$expected_main_head"
  git -C "$main_root" merge --no-ff "$feature_branch" -m "merge: bring change $change_id into main" || fail "$stage" "main 合并失败，请在 main worktree 处理冲突。"
  main_merge_commit_full="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "main 合并后无法读取 merge commit；请保留 main worktree 并人工检查。"
  main_merge_commit="$(git -C "$main_root" rev-parse --short HEAD)" || fail "$stage" "main 合并后无法读取 merge commit 短 SHA；请保留 main worktree 并人工检查。"
}

rollback_main_merge() {
  log_stage "rollback_main_merge"
  [[ -n "${main_before_merge:-}" && -n "${main_merge_commit_full:-}" ]] || fail "$stage" "缺少合并提交状态，已拒绝自动回滚，请手动恢复 main。"
  local current_main origin_main main_status
  current_main="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "无法确认本地 main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  git -C "$main_root" fetch origin main >/dev/null || fail "$stage" "无法确认 origin/main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  origin_main="$(git -C "$main_root" rev-parse origin/main)" || fail "$stage" "无法确认 origin/main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  if [[ "$current_main" != "$main_merge_commit_full" || "$origin_main" != "$expected_main_head" ]]; then
    fail "$stage" "自动回滚条件不满足：本地 main 或 origin/main 已变化，已拒绝 reset --hard，请手动恢复 main。"
  fi
  main_status="$(read_worktree_status "$main_root")" || fail "$stage" "无法确认 main worktree 状态，已拒绝自动回滚，请手动恢复 main。"
  [[ -z "$main_status" ]] || fail "$stage" "自动回滚条件不满足：main worktree 存在 tracked、staged、unstaged 或 untracked（未跟踪）变更，已拒绝 reset --hard，请保留现场并手动恢复 main。"
  git -C "$main_root" reset --hard "$expected_main_head" || fail "$stage" "自动回滚执行失败；请保留现场并手动恢复 main 到 ${expected_main_head}。"
  echo "已回滚本地 main 到合并前提交：$main_before_merge"
}

validate_main() {
  log_stage "validate_main"
  if ! git -C "$main_root" diff --check "$expected_main_head..$main_merge_commit_full" -- || ! run_validation "$main_root"; then
    rollback_main_merge
    fail "validate_main" "main 验证失败，已回滚本地未推送的 main 合并；feature 分支现场已保留。请修复失败的验证步骤后重新运行收口脚本。"
  fi
}

push_main() {
  log_stage "push_main"
  git -C "$main_root" fetch origin main >/dev/null || fail "$stage" "main push 前无法 fetch origin/main；请保留本地 merge commit 并手动检查远端状态。"
  local current_main first_parent origin_main main_status
  current_main="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "无法读取 main push 前本地 main HEAD；请保留本地 merge commit 并人工检查。"
  first_parent="$(git -C "$main_root" rev-parse "$main_merge_commit_full^1")" || fail "$stage" "无法读取 merge commit 第一父提交；请保留本地 merge commit 并人工检查。"
  origin_main="$(git -C "$main_root" rev-parse origin/main)" || fail "$stage" "无法读取 main push 前 origin/main；请保留本地 merge commit 并人工检查远端引用。"
  [[ "$current_main" == "$main_merge_commit_full" ]] || fail "$stage" "main HEAD 已不再是脚本创建的 merge commit；请保留现场并手动检查。"
  [[ "$first_parent" == "$expected_main_head" ]] || fail "$stage" "merge commit 第一父提交不是预检 main；请保留现场并手动检查。"
  [[ "$origin_main" == "$expected_main_head" ]] || fail "$stage" "origin/main 在验证期间已变化；请保留本地 merge commit，人工同步后再推送。"
  main_status="$(read_worktree_status "$main_root")" || fail "$stage" "main push 前无法读取 worktree 状态；请保留现场并人工处理。"
  [[ -z "$main_status" ]] || fail "$stage" "main push 前 worktree 不干净；请保留现场并人工处理。"
  git -C "$main_root" push origin "$main_merge_commit_full:refs/heads/main" || fail "$stage" "main push 失败；origin/main 可能已包含合并提交 ${main_merge_commit}。本地 merge commit 和 feature worktree 已保留，请手动检查 origin/main 后恢复或重试。"
  main_push_result="pushed"
}

cleanup_local_feature() {
  log_stage "cleanup_local_feature"
  local feature_status status_line path
  feature_status="$(read_worktree_status "$feature_root")" || fail "$stage" "无法读取 feature worktree 状态；origin/main 可能已包含合并提交。为避免删除用户改动，已保留 worktree 和本地 feature 分支，请人工完成本地清理。"
  while IFS= read -r status_line; do
    [[ -z "$status_line" ]] && continue
    if [[ "$status_line" == "?? "* ]]; then
      path="${status_line#?? }"
      [[ "$path" == ".codegraph/" || "$path" == .codegraph/* ]] && continue
    fi
    fail "$stage" "feature worktree 在提交/推送后出现未提交状态：${status_line}。origin/main 可能已包含合并提交；为避免删除用户改动，已保留 worktree 和本地 feature 分支，请人工完成本地清理。"
  done <<< "$feature_status"

  rm -rf "$feature_root/.codegraph" || fail "$stage" "无法清理允许的 .codegraph/ 本地状态；origin/main 可能已包含合并提交。feature worktree 和分支已保留，请人工完成本地清理。"
  git -C "$main_root" worktree remove "$feature_root" || fail "$stage" "删除 feature worktree 失败；origin/main 可能已包含合并提交，本地 feature 分支仍保留，请人工运行 git worktree remove。"
  git -C "$main_root" branch -d "$feature_branch" || fail "$stage" "feature worktree 已删除，但本地 feature 分支删除失败；origin/main 可能已包含合并提交，请人工检查后运行 git branch -d。"
  cleanup_result="worktree_removed_and_branch_deleted"
}

summary() {
  echo "close iteration complete"
  echo "change_id=$change_id"
  echo "feature_branch=$feature_branch"
  echo "feature_commit=${feature_commit:-unknown}"
  echo "main_merge_commit=${main_merge_commit:-unknown}"
  echo "main_push_result=$main_push_result"
  echo "cleanup_result=$cleanup_result"
}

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

main "$@"
