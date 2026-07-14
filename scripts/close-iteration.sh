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
