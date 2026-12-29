#!/usr/bin/env bash
# Real macOS smoke verification for a packaged Flick.app bundle:
#   1. Verifies bundle layout, architecture, Info.plist (LSUIElement=true), and codesign signature.
#   2. Launches Contents/MacOS/flick in --headless mode against a fresh data dir with
#      a bounded --smoke-exit-ms timer and asserts clean exit 0.
#
# Usage: scripts/e2e-macos.sh --app <path/to/Flick.app>
set -euo pipefail

APP_PATH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --app) APP_PATH="${2:?--app needs a value}"; shift 2 ;;
    --app=*) APP_PATH="${1#--app=}"; shift ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

[[ -n "$APP_PATH" && -d "$APP_PATH" ]] || { echo "Flick.app not found: $APP_PATH" >&2; exit 1; }

FLICK_BIN="$APP_PATH/Contents/MacOS/flick"
BUNDLE_FILE="$APP_PATH/Contents/Resources/nsh/bundle.nshc"
ICON_FILE="$APP_PATH/Contents/Resources/AppIcon.icns"
PLIST_FILE="$APP_PATH/Contents/Info.plist"

echo "==> [1/2] Bundle layout & signature"
for f in "$FLICK_BIN" "$BUNDLE_FILE" "$ICON_FILE" "$PLIST_FILE"; do
  [[ -e "$f" ]] || { echo "Missing bundle file: $f" >&2; exit 1; }
done
file "$FLICK_BIN"
lsui="$(plutil -extract LSUIElement raw "$PLIST_FILE" 2>/dev/null || true)"
[[ "$lsui" == "true" ]] || { echo "Expected LSUIElement=true in Info.plist, got: $lsui" >&2; exit 1; }
codesign --verify --deep --strict "$APP_PATH"
echo "codesign & Info.plist (LSUIElement=true) verify OK"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/flick-macos-e2e.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "==> [2/2] Headless AppKit host smoke boot"
"$FLICK_BIN" --headless --data-dir "$TMP_DIR/data" --smoke-exit-ms 1500
echo "Flick.app headless boot exited cleanly (0)"
