#!/usr/bin/env bash
# Builds the macOS Apple Silicon (or x86_64) Flick app end to end:
# NSH bundle, Rust AppKit host, AppIcon.icns, Flick.app bundle, ad-hoc (or Developer ID) codesign,
# and .zip / .dmg + .sha256 outputs.
#
# Usage: scripts/build-macos.sh [--debug|--release] [--arch arm64|x86_64] [--sign <identity|->]
#                               [--allow-dirty] [--version <ver>] [--out-dir <dir>] [--skip-dmg]
#   --debug         Build daily debug bundle (default): version <base>-<sha>[-dirty]
#   --release       Build release bundle: clean version <base>, NSH --release bundle
#   --arch <arch>   Target architecture: arm64 (default) or x86_64
#   --sign <id>     codesign identity (default: "-" for ad-hoc signing; "none" to skip)
#   --allow-dirty   Allow --release from a dirty git working tree
#   --version <v>   Override display version string
#   --out-dir <d>   Output directory (default: macos/build/outputs/<variant>)
#   --skip-dmg      Skip creating the .dmg disk image
#
# Env: NSH, CARGO
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "scripts/build-macos.sh must run on macOS (current OS: $(uname -s))" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VARIANT="debug"
ARCH="arm64"
SIGN_ID="-"
ALLOW_DIRTY=0
EXPLICIT_VERSION=""
OUT_DIR=""
SKIP_DMG=0

require_val() {
  [[ $# -ge 2 && -n "$2" ]] || { echo "$1 needs a value" >&2; exit 2; }
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --release) VARIANT=release; shift ;;
    --debug) VARIANT=debug; shift ;;
    --arch) require_val "$@"; ARCH="$2"; shift 2 ;;
    --arch=*) ARCH="${1#--arch=}"; shift ;;
    --sign) require_val "$@"; SIGN_ID="$2"; shift 2 ;;
    --sign=*) SIGN_ID="${1#--sign=}"; shift ;;
    --allow-dirty) ALLOW_DIRTY=1; shift ;;
    --version) require_val "$@"; EXPLICIT_VERSION="$2"; shift 2 ;;
    --version=*) EXPLICIT_VERSION="${1#--version=}"; shift ;;
    --out-dir) require_val "$@"; OUT_DIR="$2"; shift 2 ;;
    --out-dir=*) OUT_DIR="${1#--out-dir=}"; shift ;;
    --skip-dmg) SKIP_DMG=1; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

case "$ARCH" in
  arm64)  RUST_TARGET="aarch64-apple-darwin" ;;
  x86_64) RUST_TARGET="x86_64-apple-darwin" ;;
  *) echo "unsupported --arch: $ARCH (expected arm64 or x86_64)" >&2; exit 2 ;;
esac

NSH="${NSH:-$(command -v nsh || echo "$HOME/.local/bin/nsh")}"
CARGO="${CARGO:-$(command -v cargo)}"

BASE_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$ROOT/nsh.json")"
[[ -n "$BASE_VERSION" ]] || { echo "Failed to read version from $ROOT/nsh.json" >&2; exit 1; }

git_sha="$(git -C "$ROOT" rev-parse --short=7 HEAD 2>/dev/null || true)"
git_dirty=""
if [[ -n "$git_sha" ]] && [[ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null || true)" ]]; then
  git_dirty="-dirty"
fi

if [[ "$VARIANT" == release ]]; then
  if [[ -n "$git_dirty" && "$ALLOW_DIRTY" -ne 1 ]]; then
    echo "Refusing to build release from a dirty git working tree (commit/stash or pass --allow-dirty)." >&2
    exit 1
  fi
  VERSION_STR="${EXPLICIT_VERSION:-$BASE_VERSION}"
else
  if [[ -n "$EXPLICIT_VERSION" ]]; then
    VERSION_STR="$EXPLICIT_VERSION"
  elif [[ -n "$git_sha" ]]; then
    VERSION_STR="${BASE_VERSION}-${git_sha}${git_dirty}"
  else
    VERSION_STR="${BASE_VERSION}-nogit"
  fi
fi

BUILD_NUM="$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 1)"
[[ "$BUILD_NUM" =~ ^[0-9]+$ ]] || BUILD_NUM=1

OUT_DIR="${OUT_DIR:-$ROOT/macos/build/outputs/$VARIANT}"
STAGE_DIR="$ROOT/macos/build/stage-$VARIANT-$ARCH"
APP_BUNDLE="$OUT_DIR/Flick.app"

rm -rf "$STAGE_DIR" "$APP_BUNDLE"
mkdir -p "$OUT_DIR" "$STAGE_DIR"

echo "==> Variant: $VARIANT, Version: $VERSION_STR (build $BUILD_NUM), Arch: $ARCH ($RUST_TARGET)"

echo "==> [1/4] NSH bundle ($VARIANT)"
nsh_build_args=(build App.tsx --out "$STAGE_DIR/nsh")
if [[ "$VARIANT" == release ]]; then
  nsh_build_args+=(--release)
fi
(cd "$ROOT" && "$NSH" "${nsh_build_args[@]}")
rm -f "$STAGE_DIR/nsh/bundle.js"
if [[ "$VARIANT" == release ]]; then
  rm -f "$STAGE_DIR/nsh/bundle.js.map"
fi
python3 -c '
import json, sys
with open(sys.argv[1], "w") as f:
    json.dump({"id": "dev.flick.app", "name": "Flick", "version": sys.argv[2]}, f, indent=2)
' "$STAGE_DIR/nsh/app.json" "$VERSION_STR"

echo "==> [2/4] Rust AppKit host ($RUST_TARGET)"
MACOSX_DEPLOYMENT_TARGET=14.0 "$CARGO" build \
  --manifest-path "$ROOT/macos/Cargo.toml" \
  --release \
  --target "$RUST_TARGET"
RUST_BIN="$ROOT/macos/target/$RUST_TARGET/release/flick"
[[ -x "$RUST_BIN" ]] || { echo "Rust binary not found: $RUST_BIN" >&2; exit 1; }

echo "==> [3/4] AppIcon.icns"
ICONSET_DIR="$STAGE_DIR/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"
swift "$ROOT/macos/render-icon.swift" "$STAGE_DIR/icon-1024.png"
for sz in 16 32 128 256 512; do
  sips -z "$sz" "$sz" "$STAGE_DIR/icon-1024.png" --out "$ICONSET_DIR/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z "$sz2" "$sz2" "$STAGE_DIR/icon-1024.png" --out "$ICONSET_DIR/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET_DIR" -o "$STAGE_DIR/AppIcon.icns"

echo "==> [4/4] Assemble Flick.app, codesign, and package"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
cp "$RUST_BIN" "$APP_BUNDLE/Contents/MacOS/flick"
chmod 0755 "$APP_BUNDLE/Contents/MacOS/flick"
cp -R "$STAGE_DIR/nsh" "$APP_BUNDLE/Contents/Resources/nsh"
cp "$STAGE_DIR/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"

cat >"$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Flick</string>
  <key>CFBundleExecutable</key>
  <string>flick</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>dev.flick.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Flick</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${BASE_VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${BUILD_NUM}</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

if [[ "$SIGN_ID" != "none" ]]; then
  codesign --force --deep --sign "$SIGN_ID" "$APP_BUNDLE"
  codesign --verify --deep --strict "$APP_BUNDLE"
fi

SUFFIX=""
if [[ "$VARIANT" == debug ]]; then
  SUFFIX="-debug"
fi
BASE_OUT="Flick-v${VERSION_STR}-macos-${ARCH}${SUFFIX}"

ZIP_PATH="$OUT_DIR/${BASE_OUT}.zip"
rm -f "$ZIP_PATH"
ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$ZIP_PATH"

echo "App bundle: $APP_BUNDLE ($(du -sh "$APP_BUNDLE" | cut -f1))"
echo "ZIP:        $ZIP_PATH ($(du -sh "$ZIP_PATH" | cut -f1))"
shasum -a 256 "$ZIP_PATH" | tee "${ZIP_PATH}.sha256"

if [[ "$SKIP_DMG" -ne 1 ]]; then
  DMG_STAGE="$STAGE_DIR/dmg"
  DMG_PATH="$OUT_DIR/${BASE_OUT}.dmg"
  rm -rf "$DMG_STAGE" "$DMG_PATH"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_BUNDLE" "$DMG_STAGE/Flick.app"
  ln -s /Applications "$DMG_STAGE/Applications"
  hdiutil create -volname "Flick" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DMG_PATH" >/dev/null
  echo "DMG:        $DMG_PATH ($(du -sh "$DMG_PATH" | cut -f1))"
  shasum -a 256 "$DMG_PATH" | tee "${DMG_PATH}.sha256"
fi
