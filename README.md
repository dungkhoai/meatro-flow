<div align="center">

<img src="docs/images/logo.png" width="96" alt="">

# Meatro Flow

**A map of every screen in your Android, iOS or web app**

[![Release](https://img.shields.io/github/v/release/dungkhoai/meatro-flow?color=2f6fed)](https://github.com/dungkhoai/meatro-flow/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/dungkhoai/meatro-flow/rust.yml?branch=main&label=build)](https://github.com/dungkhoai/meatro-flow/actions/workflows/rust.yml)
![Platforms](https://img.shields.io/badge/desktop-Linux%20%7C%20macOS%20%7C%20Windows-444)
![Rust](https://img.shields.io/badge/built%20with-Rust-b7410e)

[Install](#install) · [Try it](#try-it-now) · [Connect an agent](#connect-an-agent) · [Screenshots](#screenshots) · [Guide](docs/guide.md)

**English** · [Tiếng Việt](README.vi.md)

![Screen map with the path to the Checkout screen](docs/images/flow.png)

</div>

Each screen has a real screenshot, and each arrow shows which button opens which screen. Every screen comes with its
[Maestro](https://maestro.dev) path, so **one command recaptures exactly that screen**, and every bug is attached to a screen
together with the way to reach it.

## What it does

| | |
|---|---|
| **Screen map** | Every screen and its states (empty cart, invalid coupon…), with the taps that lead there |
| **Capture only what is needed** | Recapture one screen, the ones whose code changed, or all of them, in parallel on several devices or on the web |
| **Compare versions** | Side by side, slide, or pixel difference, with a box around the area that changed |
| **Mark bugs on the image** | Drag over the problem to create a task, then mark Pass or Fail from the before and after images |
| **Agents can do the work** | Claude Code, Codex, Cursor… read the map, fix tasks and ask to recapture through MCP |
| **Your source stays clean** | The data is stored outside your repo; share a project with another computer by link |

Three ways to use it, all on the same data: the **desktop app** (Meatro Flow R), the **`mflow` command** for the terminal and CI,
and a **web viewer** (`mflow serve`).

## Install

Download from [Releases](https://github.com/dungkhoai/meatro-flow/releases/latest). The app includes the `mflow` command; Node is not needed.

| Computer | File | Install |
|---|---|---|
| Ubuntu, Debian | `…-linux-amd64.deb` | `sudo apt install ./Meatro-Flow-R-*-linux-amd64.deb` |
| Other Linux | `…-linux-amd64.tar.gz` | extract and run `./install.sh`; installs into `~/.local` |
| macOS (Apple Silicon, Intel) | `…-mac-arm64.dmg`, `…-mac-x86_64.dmg` | drag into Applications. First time: System Settings → Privacy & Security → **Open Anyway** |
| Windows | `…-win-x64.exe` | run the installer. SmartScreen: **More info → Run anyway** |

The macOS and Windows builds are not signed, so the system warns you the first time. Use `SHA256SUMS.txt` to check your download.
The `.deb` puts `mflow` on your PATH; on other systems the app's **Help** page has the line that makes `mflow` available.

Capturing screens also needs [Maestro](https://maestro.dev) (Java 17+), plus `adb` for Android or Xcode for iOS. Web apps need only
Maestro. Taking frames from a video needs `ffmpeg`. Viewing screens, tasks and EVD needs nothing else.

The app and `mflow` are in English by default. To switch to Vietnamese, click **English** in the status bar or run `mflow lang vi`.

## Try it now

Get the source and open the sample project with the `mflow` you installed:

```
git clone https://github.com/dungkhoai/meatro-flow && cd meatro-flow
mflow serve --dir examples/shop      # web viewer at http://127.0.0.1:4600; or drop the examples/shop folder on the app
```

The web app is captured for real with Maestro, no device needed (the sample app needs Node to run):

```
node examples/web-shop/serve.mjs &                               # the app at http://localhost:5180
mflow capture --all --dir examples/web-shop --workers 2          # headless Chromium in parallel
mflow serve --dir examples/web-shop
```

## Connect an agent

With the app open, run once for all projects (the exact address is on the app's Projects page):

```bash
claude mcp add --transport http --scope user meatro-flow http://127.0.0.1:4610/mcp   # Claude Code
codex mcp add meatro-flow --url http://127.0.0.1:4610/mcp                             # Codex
```

Then open the agent in your app's folder and say:

- "Create a screen map for this app with Meatro Flow", to start a new project.
- "Take work from the Meatro Flow app", to fix the tasks you send.

The [guide](docs/guide.md#connect-an-agent-with-mcp) lists every tool and covers the [Claude Code plugin](docs/guide.md#claude-code-plugin).
To set up an app by hand, see [Integrate it into your app](docs/guide.md#integrate-it-into-your-app).

## Screenshots

Taken in the app with the sample project `examples/shop`. The phone screens inside are demo images.

| **Compare versions**: the orange box is the area that changed | **Task board**: each card shows the image cropped to the problem |
|---|---|
| <a href="docs/images/compare.png"><img src="docs/images/compare.png" alt="Before and after a fix"></a> | <a href="docs/images/tasks.png"><img src="docs/images/tasks.png" alt="Task board"></a> |
| **Runs**: which screens changed, which failed and at which button | **Mark what needs fixing**: drag on the image and describe the problem |
| <a href="docs/images/runs.png"><img src="docs/images/runs.png" alt="A run with a path error"></a> | <a href="docs/images/region.png"><img src="docs/images/region.png" alt="Marking an area and creating a task on a screenshot" height="300"></a> |

<details>
<summary>More screenshots</summary>

**Projects**: every project on your computer, what is waiting for you, and how to connect an agent.

![First page with the list of projects](docs/images/home.png)

**Screen states**: empty cart, cart with items and invalid coupon sit together in one group. The panel on the right shows the images of all the states;
click one to view it and add tasks to that state.

![The states of the Cart screen](docs/images/states.png)

**Screen grid**: quick filters for screens that need recapturing, changed in the last run, have path errors or have open tasks.

![Screens in a grid, by group](docs/images/screens.png)

**EVD** (evidence): images and videos from the build being tested, grouped by build. Mark bugs on the image and they go straight to the task board.

![Grid of EVD images by build](docs/images/evd.png)

**Compare versions**: side by side, slide, or difference. The orange box is the area that changed.

![Pixel difference](docs/images/compare-diff.png)

**Working between two computers**: share projects with another computer over the local network, Cloudflare or ngrok.

<img src="docs/images/host.png" alt="The Let others connect dialog" width="620">

</details>

## Documentation

| | |
|---|---|
| [Meatro Flow guide](docs/guide.md) | Setup and reference: [Desktop app](docs/guide.md#desktop-app) · [Integrate it into your app](docs/guide.md#integrate-it-into-your-app) · [Commands](docs/guide.md#commands) · [One file per screen](docs/guide.md#one-file-per-screen) · [Screen states](docs/guide.md#screen-states) · [Capturing fast, and only what is needed](docs/guide.md#capturing-fast-and-only-what-is-needed) · [API mocks](docs/guide.md#api-mocks) · [Screenshot versions and runs](docs/guide.md#screenshot-versions-and-runs) · [The pages](docs/guide.md#the-pages) · [Agents fixing tasks](docs/guide.md#agents-fixing-tasks) · [The data folder](docs/guide.md#the-data-folder) |
| [Development](docs/development.md) | Build from source, package, work on the web viewer |
| [CONVENTIONS.md](CONVENTIONS.md) | Conventions for ids and declarations |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version (in Vietnamese) |

## Roadmap

On the roadmap: `mflow scan` (generate screens.yaml from the code), `verify` and
`explore` (check/discover transitions at run time), tappable areas on images,
and sync with Jira/GitHub Issues.
