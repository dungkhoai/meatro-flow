# Development

[Back to the README](../README.md) · [Tiếng Việt](development.vi.md)

The app, CLI, MCP and mock server are written in Rust on one shared core; the app's UI uses gpui-kit. The web viewer is React.

| Folder | Contents |
| --- | --- |
| `crates/core/` | Core: screen map, capture, image comparison, tasks, HTTP + MCP server, mocks, host/client |
| `crates/cli/` | The `mflow` command |
| `crates/app/` | The desktop app `meatro-flow-r` |
| `viewer-src/`, `viewer/` | Web viewer: React source and build. The build is embedded in the app and in `mflow` |
| `sdk/android/` | `Modifier.mflowScreen` / `mflowAction` for Compose |
| `sdk/ios/` | Swift package `MeatroFlow`: `.mflowScreen` / `.mflowAction` for SwiftUI and UIKit |
| `sdk/web/` | `mflowScreen` / `mflowAction` / `seed` for the web (React, Vue, Svelte, Angular, plain JS), no dependencies |
| `skill/meatro-flow/` | Guide for agents, embedded in the MCP `guide` tool and `mflow guide` |
| `templates/` | Files created by `mflow init` |
| `examples/` | Sample apps: `shop` (Android, 13 screens + 4 states), `web-shop` (a web app that really runs) |
| `packaging/` | Packages for the three operating systems |
| `plugins/`, `.claude-plugin/` | Claude Code plugin (only skills and a script that calls the installed `mflow`) and marketplace |
| `CONVENTIONS.md` | Conventions for ids and declarations, for your team |

You need [Rust](https://rustup.rs); `rust-toolchain.toml` picks the right version.

```bash
# Ubuntu/Debian: sudo apt install libxkbcommon-x11-dev libxkbcommon-dev libwayland-dev libxcb1-dev libfontconfig-dev
cargo run --release -p meatro-flow-r     # open the app
cargo build --release --workspace        # target/release/{meatro-flow-r,mflow}
cargo test --workspace                   # test the core, CLI and app
```

Package into `target/dist/` after a release build: `packaging/linux.sh`, `packaging/mac.sh`, or
`iscc /DVersion=<version> packaging\windows.iss`. `.github/workflows/rust.yml` runs the tests, starts the app and builds packages on all three operating
systems on every push to `main`; pushing a `v*` tag also creates a GitHub Release.

Working on the web viewer (needs Node 20+):

```
npm install
mflow serve --dir examples/shop    # API server on port 4600
npm run dev:viewer                 # Vite on 5173, proxies /api and /p/<id>/api… to 4600 (open /p/<id>/)
npm run build:viewer               # builds into viewer/ (commit it), then rebuild the app and mflow
```
