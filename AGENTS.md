# Flick Agent Instructions

A minimalist macOS launcher for apps, files, and quick math, built with NSH (TSX UI) and a thin Rust macOS AppKit host (`macos/`).

## Product Invariants

- **Launcher first, restrained utilities**: Flick is a minimalist macOS launcher centered on instant app launching, not a full Spotlight/Raycast replacement. Built-in utilities (inline calculator, on-demand file search) must remain lightweight, unobtrusive, and zero-overhead.
- **Single-bar empty state**: when the launcher input is empty, show only the search bar (no recent list, no footer clutter). Expand dynamically once the user types.
- **No default global hotkey**: fresh installs start with `hotkey: null`. Whenever no hotkey is configured on launch, open directly on the Settings screen so the user records/picks their own shortcut.
- **Hidden Dock & Menu Bar by default**: runs as an `LSUIElement` (`ActivationPolicy::Accessory`) so it never appears in the Dock, and hides the menu bar tray icon by default (`showMenuBarIcon: false`, toggleable in Settings via `Tray.set(null)` vs `Tray.set(...)`).
- **Zero background crawler**: file search queries macOS Spotlight (`mdfind`) on demand instead of maintaining a custom file index.
- **Base version**: single source of truth is `nsh.json` (`"version"`).

## Verification

- **TSX typecheck & headless UI tests**: `nsh check && nsh test`
- **Rust host unit tests (Linux & macOS)**: `cargo test --manifest-path macos/Cargo.toml`
- **Web preview build**: `nsh package --target web && node scripts/serve-preview.mjs`
- **macOS ARM64 build & E2E (on macOS / GitHub Actions `macos-15`)**:
  - `./scripts/build-macos.sh [--debug|--release] [--arch arm64]` → outputs `macos/build/outputs/<variant>/Flick.app`, `.zip`, `.dmg`, `.sha256`
  - `./scripts/e2e-macos.sh --app macos/build/outputs/<variant>/Flick.app`
  - CI workflow `.github/workflows/macos.yml` triggers via manual `workflow_dispatch` or `v*` / `macos-ci-*` tags (never on ordinary pushes).

## Brand Icon Sync

Keep the ceramic minimalist sheared "F" Flick mark consistent across:
- `src/components/Icons.tsx` (`PATHS.flick`, `PATHS.flickBadge`, `BrandMark`)
- `src/assets/tray.svg`
- `macos/render-icon.swift`
- `scripts/serve-preview.mjs` (`FAVICON`)
- `scripts/preview.html`
