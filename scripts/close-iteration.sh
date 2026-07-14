#!/usr/bin/env bash
set -Eeuo pipefail

stage="init"
feature_branch=""
change_id=""
feature_root=""
main_root=""
main_merge_commit_full=""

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
  main_merge_commit_full="$(git -C "$main_root" rev-parse HEAD)"
  main_merge_commit="$(git -C "$main_root" rev-parse --short HEAD)"
}

rollback_main_merge() {
  log_stage "rollback_main_merge"
  [[ -n "${main_before_merge:-}" && -n "${main_merge_commit_full:-}" ]] || fail "$stage" "缺少合并提交状态，已拒绝自动回滚，请手动恢复 main。"
  local current_main origin_main merge_changed_paths dirty_path status_line
  current_main="$(git -C "$main_root" rev-parse HEAD)" || fail "$stage" "无法确认本地 main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  git -C "$main_root" fetch origin main >/dev/null || fail "$stage" "无法确认 origin/main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  origin_main="$(git -C "$main_root" rev-parse origin/main)" || fail "$stage" "无法确认 origin/main 当前提交，已拒绝自动回滚，请手动恢复 main。"
  if [[ "$current_main" != "$main_merge_commit_full" || "$origin_main" != "$main_before_merge" ]]; then
    fail "$stage" "自动回滚条件不满足：本地 main 或 origin/main 已变化，已拒绝 reset --hard，请手动恢复 main。"
  fi
  merge_changed_paths="$(git -C "$main_root" diff --name-only "$main_merge_commit_full^1" "$main_merge_commit_full")"
  while IFS= read -r dirty_path; do
    [[ -z "$dirty_path" ]] && continue
    if ! printf '%s\n' "$merge_changed_paths" | grep -Fqx -- "$dirty_path"; then
      fail "$stage" "自动回滚条件不满足：main worktree 存在合并范围外的已跟踪修改：${dirty_path}，已拒绝 reset --hard，请手动恢复 main。"
    fi
  done <<< "$(git -C "$main_root" diff --name-only HEAD)"
  while IFS= read -r status_line; do
    [[ -z "$status_line" ]] && continue
    if [[ "$status_line" == "?? "* ]]; then
      fail "$stage" "自动回滚条件不满足：main worktree 存在未跟踪文件：${status_line#?? }，已拒绝 reset --hard，请手动恢复 main。"
    fi
  done < <(git -C "$main_root" status --porcelain=v1)
  git -C "$main_root" reset --hard "$main_before_merge"
  echo "已回滚本地 main 到合并前提交：$main_before_merge"
}

validate_main() {
  log_stage "validate_main"
  if ! run_validation "$main_root"; then
    rollback_main_merge
    fail "$stage" "main 验证失败，已回滚本地未推送的 main 合并；feature 分支现场已保留。"
  fi
}

push_main() {
  log_stage "push_main"
  git -C "$main_root" push origin main
}

cleanup_local_feature() {
  log_stage "cleanup_local_feature"
  ensure_feature_status
  git -C "$main_root" worktree remove --force "$feature_root"
  git -C "$main_root" branch -d "$feature_branch"
}

summary() {
  echo "close iteration complete"
  echo "change_id=$change_id"
  echo "feature_branch=$feature_branch"
  echo "feature_commit=${feature_commit:-unknown}"
  echo "main_merge_commit=${main_merge_commit:-unknown}"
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
