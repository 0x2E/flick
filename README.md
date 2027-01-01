# Flick

A minimalist macOS launcher for apps, files, and quick math, built with [NSH](https://github.com/longbridge/nsh).

## Features

- **App Launcher** — instant fuzzy & acronym matching across installed macOS apps with frecency ranking.
- **Calculator** — inline math expressions (`(199 + 49) * 0.85`, `200 - 15%`, `15% of 2800`, `sqrt(144) * 3`), `↵` to copy, `⌘↵` to chain.
- **File Search** — zero-overhead local file search powered by macOS Spotlight (`mdfind`), unified search or `f ` / `/` files-only filter, `↵` to open, `⌘↵` to reveal in Finder.
- **Minimal by design** — single search bar when empty; no default global hotkey (auto-opens Settings on first launch until you pick one); hidden from Dock (`LSUIElement`) and hidden from the menu bar by default (optional toggle in Settings).

## Development

```bash
# Typecheck & headless UI tests
nsh check
nsh test

# Rust host unit tests (works on Linux & macOS)
cargo test --manifest-path macos/Cargo.toml

# Interactive web preview over LAN
nsh package --target web
node scripts/serve-preview.mjs

# macOS Apple Silicon app bundle (.app, .zip, .dmg) — run on macOS
./scripts/build-macos.sh --release --arch arm64
```
