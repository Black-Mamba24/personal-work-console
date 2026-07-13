#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "只支持在 macOS 本机安装花生桌面。" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BUNDLE_DIR="$REPO_ROOT/apps/desktop/src-tauri/target/release/bundle/macos"
BUILT_APP="$BUNDLE_DIR/花生桌面.app"
TARGET_APP="/Applications/花生桌面.app"
LEGACY_APP="/Applications/Personal Work Console.app"
TRASHED_TARGET_APP="$HOME/.Trash/花生桌面.app"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

if [[ ! -d "$BUILT_APP" ]]; then
  echo "找不到已构建的花生桌面.app，请先运行 Tauri release build。" >&2
  echo "期望路径：$BUILT_APP" >&2
  exit 1
fi

osascript -e 'tell application id "com.peanutdesktop.desktop" to quit' >/dev/null 2>&1 || true
osascript -e 'tell application id "com.personalworkconsole.desktop" to quit' >/dev/null 2>&1 || true

if [[ -d "$LEGACY_APP" ]]; then
  "$LSREGISTER" -u "$LEGACY_APP" >/dev/null 2>&1 || true
  mv "$LEGACY_APP" "$HOME/.Trash/Personal Work Console $(date +%Y%m%d%H%M%S).app.disabled"
fi

if [[ -d "$TRASHED_TARGET_APP" ]]; then
  "$LSREGISTER" -u "$TRASHED_TARGET_APP" >/dev/null 2>&1 || true
fi

while IFS= read -r -d '' stale_app; do
  "$LSREGISTER" -u "$stale_app" >/dev/null 2>&1 || true
  rm -rf "$stale_app"
done < <(find "$REPO_ROOT" -path '*/target/release/bundle/macos/Personal Work Console.app' -type d -prune -print0)

rm -rf "$TARGET_APP"
ditto "$BUILT_APP" "$TARGET_APP"
"$LSREGISTER" -kill -r -domain user -domain local >/dev/null 2>&1 || true
"$LSREGISTER" -gc >/dev/null 2>&1 || true
"$LSREGISTER" -f "$TARGET_APP" >/dev/null 2>&1 || true
killall NotificationCenter >/dev/null 2>&1 || true

open "$TARGET_APP"
echo "已安装并打开：$TARGET_APP"
