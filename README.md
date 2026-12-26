# Meatro Flow

**English** · [Tiếng Việt](README.vi.md)

A map of every screen in your Android, iOS or web app: each screen has a real screenshot, and each arrow
shows which button opens which screen. Every screen comes with its [Maestro](https://maestro.dev) path, so **one command recaptures
exactly that screen**, and every bug is attached to a screen together with the way to reach it.

![Screen map with the path to the Checkout screen](docs/images/flow.png)

Three ways to use it, all on the same data:

- **The Meatro Flow R app** for Linux, macOS and Windows: manages every project on your computer.
- **The `mflow` command** for the terminal and CI, with a **web viewer** (`mflow serve`) for the browser.
- **MCP**, so agents (Claude Code, Codex, Cursor…) can read the map, fix tasks and ask to recapture.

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

## Screenshots

Taken in the app with the sample project `examples/shop`. The phone screens inside are demo images.

**Projects**: every project on your computer, what is waiting for you, and how to connect an agent.

![First page with the list of projects](docs/images/home.png)

**Screen states**: empty cart, cart with items and invalid coupon sit together in one group. The panel on the right shows the images of all the states;
click one to view it and add tasks to that state.

![The states of the Cart screen](docs/images/states.png)

**Mark what needs fixing**: drag on the image and the form opens right next to the area. Click an existing area to edit it.

<img src="docs/images/region.png" alt="Marking an area and creating a task on a screenshot" width="430">

**Screen grid**: quick filters for screens that need recapturing, changed in the last run, have path errors or have open tasks.

![Screens in a grid, by group](docs/images/screens.png)

**Task board**: drag to change the status; each card shows the image cropped to the problem. *In review* opens the before and after images so you can mark Pass or Fail.

![Task board](docs/images/tasks.png)

**EVD** (evidence): images and videos from the build being tested, grouped by build. Mark bugs on the image and they go straight to the task board.

![Grid of EVD images by build](docs/images/evd.png)

**Compare versions**: side by side, slide, or difference. The orange box is the area that changed.

![Before and after a fix](docs/images/compare.png)

![Pixel difference](docs/images/compare-diff.png)

**Runs**: which screens changed and which failed. A failed screen shows the Maestro step that failed and the button it got stuck on, with a Create task button.

![A run with a path error](docs/images/runs.png)

**Working between two computers**: share projects with another computer over the local network, Cloudflare or ngrok.

<img src="docs/images/host.png" alt="The Let others connect dialog" width="620">

## Desktop app

**Meatro Flow R** manages every project on your computer in one place. The data lives outside your source code (see *Where the data is* below);
projects talk to the app only through **MCP** (agents) or the **`mflow` CLI** (terminal, CI). There is no skill to copy into the repo.

- **Projects**: every project and what is waiting for you (questions from agents, capture requests, tasks to review, failed runs).
- **Agent** page of each project: send messages, hand over tasks, answer questions, approve captures and choose the device.
- **Inside a project**: the sidebar is the screen tree (yellow dot = needs recapture, red = failed in the last run); the bottom panel has Problems and the Capture log.
  `Ctrl+P` finds screens/tasks/projects, `Ctrl+Shift+P` runs a command, `Ctrl+B` hides the sidebar, `Ctrl+J` hides the panel (macOS: `Cmd`). Change the theme
  and language at the right of the status bar.
- Closing the window quits the app, and agents are disconnected until you open it again. If a capture is running, the app asks before quitting.
- The app uses port 4610 (change it with `MFLOW_APP_PORT`) and only accepts connections from this computer. Open http://127.0.0.1:4610 in a
  browser for the web viewer. If the port is busy the app uses the next free one and shows it on the Help page.
- Screenshots are saved as lossless WebP; the first capture also converts the project's old PNG images. The old Electron 0.5.0 app cannot compare
  WebP images, so do not go back to it for a project you have captured with this version.

### Where the data is

Each project's data is in `~/.meatro-flow/projects/<id>/`. Nothing is written to your source code. Change the location with `MFLOW_DATA_DIR`.

- **Create a project**: drop the source folder on the Projects page, or click *Choose a source folder…*. The app reads the platform
  (Android, iOS, web), id and name from the build files and asks only when it cannot. Terminal: `mflow init`, or `meatro-flow-r <folder>`.
- **Worktrees and clones** of the same repo (same `origin` or same `.git`) share one set of data. When an agent works in a worktree,
  the code is read and built from that worktree. Monorepo: each app folder is its own project.
- **Older projects** that still have `.mflow/` in the source keep working where they are. The Projects page has *Move out of source…*
  (`mflow projects move <id>`): it copies the data and checks every file before using the new copy. The copy in the source stays until you click
  *Delete old copy in source…*.
- Agents edit the map with the MCP tools `read_file` and `write_file`; in the terminal `mflow where` prints the folder.
- The data no longer travels with git: other computers and teammates do not get it automatically. To back it up, copy the folder above. The old Electron 0.5.0
  app and the old CLI cannot read a project that has been moved.

Wherever the text below says `.mflow/…`, it means this data folder.

### Connect an agent with MCP

The app must be open. Run once for all projects (the exact address is on the app's Projects page):

```bash
claude mcp add --transport http --scope user meatro-flow http://127.0.0.1:4610/mcp   # Claude Code
codex mcp add meatro-flow --url http://127.0.0.1:4610/mcp                             # Codex
```

For Cursor and other agents see "Connect an agent" on the Projects page. Then open the agent in your app's folder and say
"Take work from the Meatro Flow app". An agent does not start by itself when you send a message: it must be open and waiting for work.

| Group | Tools |
|---|---|
| Projects | `list_projects`, `init_project`, `project_status`, `guide` |
| Screens | `find_screens`, `show_screen`, `validate`, `diff_screen` |
| Map files | `read_file`, `write_file` |
| Capture | `capture` (Android/iOS: the app asks you first), `wait`, `get_run` |
| Tasks | `list_tasks`, `get_task`, `create_task`, `resolve_task` |
| You | `wait_for_user`, `ask_user`, `notify_user` |

Agents that only have the CLI: `mflow guide` prints the same guide.

### Claude Code plugin

For working in Claude Code with the `mflow` command, without opening the app. The plugin uses the `mflow` that comes with the app, so
[install the app](#install) first; if `mflow` is somewhere else, set `MFLOW_BIN`.

```
/plugin marketplace add dungkhoai/meatro-flow
/plugin install meatro-flow@meatro-tools
# in one step (Claude Code 2.1.275+):
/plugin install meatro-flow --marketplace dungkhoai/meatro-flow
```

| Command | What it does |
| --- | --- |
| `/meatro-flow:setup` | Integrate the open app: create the project, add the SDK, find screens and buttons in the code, declare them, validate |
| `/meatro-flow:capture [screen…\|--stale\|--all]` | Recapture (by default the screens that need it); asks before erasing the app's data |
| `/meatro-flow:fix [N-id\|next]` | Fix a task: image of the problem area, `file:line`, fix, recapture, diff, resolve |
| `/meatro-flow:viewer [--jobs]` | Open the web viewer |
| `/meatro-flow:status` | Summary of tasks to review, screens to recapture, path errors, warnings |

The skill `meatro-flow:meatro-flow` is used automatically when Claude edits screens, so the map stays in step with the code. If you have plugin 0.5.0 or older, update it:
`claude plugin marketplace update meatro-tools`, then `claude plugin update meatro-flow@meatro-tools`. The old plugin carries a CLI written in JS that cannot read
projects whose data is outside the source.

### Working between two computers

The computer that has the projects and devices is the **host**, the other one is the **client**. Both run Meatro Flow R.

1. Host: Projects page → **Let others connect…** → choose a connection → **Start hosting** → tick the projects → type a name and **Create link**.
2. Client: Projects page → **Connect to a host…** → paste the link. You can connect to several hosts at once.

Both steps work in the app and in the web viewer. If the client computer cannot run the app, run `mflow serve` and connect from the browser.

| Connection | What you need | Notes |
|---|---|---|
| Local network | the same Wi-Fi or VPN | `http`, not encrypted; port 4620 (change it with `MFLOW_SHARE_PORT`), the firewall must allow it |
| Cloudflare | `cloudflared` installed, no account | the address changes every time; files up to 100 MB; Cloudflare offers this kind of tunnel for testing only |
| ngrok | `ngrok` installed and `ngrok config add-authtoken` | fixed address; the free plan limits traffic and requests per month |

- A client can do everything in the shared projects except recapture, open a screen on a device and cancel a run. The host blocks these; it does not just hide the buttons.
- **Anyone with a link can message the agent, and the agent edits code on the host.** Send links only to people you trust. Use one link per person; each can be revoked separately.
- The data stays on the host. A client only caches images it has viewed (up to about 500 MB).
- If local-network hosting was on when you quit the app, it turns on again next time. Cloudflare and ngrok must be started by hand.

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

## Integrate it into your app

The fastest way: connect an agent with MCP, open it in your app's folder and say "create a screen map for this app with Meatro Flow".
By hand:

1. **Install the app** from [Releases](https://github.com/dungkhoai/meatro-flow/releases/latest); it includes `mflow`.
2. **Create the project**: drop the source folder on the app's Projects page, or run in that folder:
   ```
   mflow init                                                    # reads the platform and id from the build files
   mflow init --platform android --app-id com.yourcompany.app    # when they cannot be read
   mflow init --platform web --url http://localhost:5173
   ```
   Nothing is written to your source code. `mflow where` prints the new data folder.
3. **Add the SDK**
   - Android: copy `sdk/android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt` into your app module
     (or add `sdk/android/meatroflow` as a module). Apps with View XML do not need the SDK, only ids.
   - iOS: Xcode → Add Package Dependencies → Add Local… → choose `sdk/ios`, then `import MeatroFlow`.
   - Web: copy `sdk/web/meatroflow.js` (and the `.d.ts`) into `src/`, then `<main {...mflowScreen('cart')}>`.
     The SDK sets the HTML `id` attribute because Maestro web reads `id` before `aria-label`/`data-testid`. Seeds and
     `app.launchArgs` go through the URL query. Details: `skill/meatro-flow/references/web.md`.
4. **Attach ids and declare the screens**: follow `CONVENTIONS.md`, or ask an agent: "add mflow to all the existing screens".
   The agent reads how to do it with the `guide` tool (CLI: `mflow guide`).
5. **Check and capture**:
   ```
   mflow validate --code
   mflow capture --all
   mflow serve
   ```

## Commands

| Command | What it does |
| --- | --- |
| `mflow init [--platform android\|ios --app-id <id>]` | Create a project for the source code in the current folder; the data stays outside the source |
| `mflow init --platform web --url <url>` | The same, for a web app |
| `mflow where` | Print the project's data folder |
| `mflow guide [<topic>]` | Guide for agents that only use the CLI |
| `mflow validate [<screen...>] [--code]` | Check the screen map; `--code` checks ids against the source. With `<screen>`: all errors + warnings of those screens only. Errors include the declaration file |
| `mflow status` | Short summary: last run (failures), tasks to review/open, screens to recapture, map errors |
| `mflow show <screen>` | One screen: declaration file, path, where it is reached from, buttons, states, APIs/mocks used, image, tasks |
| `mflow split [--by-group]` | Split the `screens:` block of an old screens.yaml into one file per screen |
| `mflow mock [serve\|record <set>]` | API mock sets; run the mock server to try it; record the real API into mocks |
| `mflow path <screen> [--yaml]` | Print the path to a screen (as text or as a Maestro flow) |
| `mflow open <screen> [--device <id>]` | Run the app to that screen, then stop |
| `mflow capture <screen...> [--label "Build 1.4"]` | One **run**: go to each screen, take a screenshot, compare with the previous version; if it differs, save a new version and move its tasks to "In review" |
| `mflow capture --stale [--build]` | Only the screens that need it; `--build` runs `app.build` first |
| `mflow capture --changed [--base main]` | Only screens whose files changed (from `git diff`) |
| `mflow capture --all [--devices auto] [--workers N]` | Everything; runs in parallel with several devices or on the web |
| `mflow capture <arguments> --dry-run` | Only print which screens would be captured and in which flows (does not run Maestro) |
| `mflow runs [<R-id>]` | List runs, or show one: changed screens (vN → vM, % of pixels), failed screens (Maestro step, button it got stuck on) |
| `mflow versions <screen>` | Screenshot versions of a screen and the runs that made them |
| `mflow diff <screen> [vA] [vB]` | Compare two versions by pixel; writes a diff image and boxes around the changed areas |
| `mflow note <screen> "<text>" [--element] [--region x,y,w,h] [--type] [--author]` | Create a note/task; `--region` marks an area on the image (fractions 0..1). In the viewer: drag on the image |
| `mflow notes [--screen] [--status]` | List tasks with the path to their screen |
| `mflow note-status <N-id> <open\|in_progress\|review\|done>` | Change a task's status |
| `mflow task <N-id> [--json]` | Context for agents: text, `file:line`, path, image with a red box + **image cropped to the area to fix** |
| `mflow next [--screen] [--type] [--json]` | Next task to do, with the same context as `task` |
| `mflow resolve <N-id> "<what you changed>"` | Record the fix and move the task to review |
| `mflow clean [--keep 3] [--runs 3] [--only <items>] [--yes]` | Free up space: duplicate images, old images, failure logs, temporary files. Without `--yes`, only prints what would be deleted |
| `mflow graph [--out file.json]` | Export everything as JSON (for viewers/tools; agents use the shorter `status`/`show`) |
| `mflow serve [--port 4600] [--jobs] [--watch]` | Open the web viewer for every project on this computer; `--jobs` allows capturing from the viewer, `--watch` captures when the code changes |
| `mflow projects [add <folder> \| move <id> \| remove <id>]` | List of projects; `move` moves an old `.mflow/` out of the source |
| `mflow lang [en\|vi]` | Language of the app and of `mflow` (default: English) |

## One file per screen

A web app or a large app has hundreds of screens, each with several states: one `screens.yaml` with thousands of lines is hard
to edit and costs a lot of tokens when an agent reads it. So the map is split:

```
.mflow/
  screens.yaml              # app + subflows (short, rarely changes)
  screens/
    home.yaml               # screen id = file name
    account/                # subfolder = default group
      login.yaml            # the login screen and its states login@fail, login@locked...
      profile.yaml
```

To change a screen, open only its file. Agents use `mflow show <screen>` to get its declaration file, the screens that lead to it, buttons,
states, image and tasks without reading the whole map; `validate` prints the file of each screen with errors. If you edit a screen's file
(steps, ready, states) after its last capture, `capture --stale` recaptures exactly that screen. Repos that use a `screens:` block
in screens.yaml still work; `mflow split` (or `--by-group` for folders by group) splits it once and keeps the comments.

## Screen states

A screen often has several forms: empty cart / with items, no orders yet, nothing found, form with errors.
Declare them in the screen's `states:`. Each state has the id `<screen>@<name>` and its own image, versions and tasks,
and on the map they sit in **one group, in a row** next to the screen's main image. The screen's panel shows the images
of all the states; click one to switch and add tasks to exactly that state.

```yaml
# .mflow/screens/cart.yaml: the screen and all its states in one file
name: Cart
defaultState: Empty cart         # name of the main image
ready: txt_cart_empty
states:
  has_item:                      # cart@has_item: different data
    name: With items
    requires: [cart_has_item]    # seed subflow: the app fills the cart by itself
    ready: cell_cart_item        # element that exists only in this state
    actions:                     # buttons that exist only when the cart has items
      - { id: btn_checkout, label: Checkout, to: checkout }
  coupon_invalid:                # cart@coupon_invalid: different interaction, continues from has_item
    name: Invalid coupon
    from: has_item
    steps:
      - tapOn: { id: input_coupon }
      - inputText: WRONGCODE
      - tapOn: { id: btn_apply_coupon }
    ready: txt_coupon_error
```

Enter a state with `requires` (different data), `steps` (acting on the screen) or `from` (continue from another
state). A button that exists in only one state goes in that state's `actions`: the path to Checkout then goes through
`cart@has_item` by itself and brings the seeded cart with it. States that differ only by interaction are captured in the same flow as their screen.

## Capturing fast, and only what is needed

**Only the right screens.** `--stale` (*Screens that need it* in the app) captures only screens that have no screenshot, failed in the last run,
have code changed since their last capture, or have a task reported fixed after it. `--all` captures
everything.

**Fast on one device.** A native app runs on one device, so screens must run one after another; mflow opens the app fewer times
instead:

- Screens on the way to a deeper screen are captured **along the way** in the same flow (only when the path and subflows are
  exactly the same as when captured alone, so images do not differ). Sample app: 16 images (12 screens + 4 states) take only 9 app launches.
- All flows of a run go in **one Maestro call** (Maestro and its driver start once).
- Every image is saved as soon as it is taken; if a flow stops partway, the screens captured before that are kept.
- **No repeated sign-in or seeding** (declared in `subflows:`):
  - `keep: true` (sign-in): runs only the first time on each device; later flows that need exactly that subflow reopen the app
    without erasing its data. Sample app: sign-ins go from 8 to 4.
  - `seed: true`: the debug build loads the data when Maestro opens it with `mflow_seed=…` (`MeatroFlow.seed` in the SDK),
    no UI taps, and images stay clean.
  - `shell: ./seed.sh`: seeds the backend, once for the whole run.

  ```yaml
  subflows:
    login:         { file: subflows/login.yaml, keep: true }
    cart_has_item: { seed: true }
    orders:        { shell: ./scripts/seed-orders.sh }
  ```

**Screens that get data from an API.** To avoid capturing while loading: `mflowScreen("orders", loading = isLoading)` in the SDK
(while loading the id is `screen_orders__loading`, so Maestro waits), or `ready: cell_order` in the screen's file.
Slow API: `timeout` on the screen or `app.timeout`. Unreliable API: a failed flow is retried (`app.retries`, default 1), and
a screen that passes on retry is marked *flaky*. Data that keeps changing: API mocks (next section), a `shell` subflow that resets the
backend, or `shotIgnore` for areas that always change.

**In parallel when possible.** Several devices: `--devices auto` (or `--devices id1,id2`) splits the flows across devices,
longest first. Web apps (`platform: web`, `url: …`): `--workers 10` runs 10 headless browsers at once.

**Capturing from the viewer.** The app has *Recapture…* buttons for a screen, for the screens shown in the grid and for everything that needs it;
the web viewer gets them with `mflow serve --jobs`. Requests go into a queue and run one at a time, because they share the devices:

- A new request is merged into a job that is still waiting.
- A screen already waiting in the running job is not captured twice.
- Small jobs (a person asking for 1–3 screens) go before large ones.

Progress, the current screen and the Maestro log are on the Runs page and in the Capture log panel, with a Cancel button. `--watch` follows the code
files of the screens: 4 seconds after a file is saved it queues the screens that need recapturing, building first with `app.build` if it is
declared (e.g. `./gradlew installDebug`). Jobs control the device and erase the app's data, so `mflow serve` runs them only with `--jobs`.

## API mocks

Screenshots taken with a real API change with stock, time and order status, so every run makes new versions. With `app.mock`
on, mflow runs a mock server during capture and the app calls it instead of the real API. The data comes from the project's JSON files:

```
.mflow/mocks/
  base/                       # base set, always used
    GET products.json
    GET orders.json
  orders_empty/               # only the APIs that differ from the base
    GET orders.json           # { "method": "GET", "path": "/orders", "body": [] }
```

```yaml
# .mflow/screens.yaml
app:
  mock: { target: https://staging.example.com/api }   # target is only for `mflow mock record`
subflows:
  orders_empty: { mock: true }
```

```yaml
# .mflow/screens/orders.yaml
states:
  empty: { name: No orders yet, requires: [orders_empty], ready: txt_orders_empty }
```

- **Agents write the mocks while they read the code** to declare a screen: from the API call (Retrofit, URLSession, fetch…) and the model/DTO
  it returns. No need to run the app or call the real API to get data, and nothing is rebuilt for each capture.
- **Choose the set per state/flow** with `requires`, just like seeds. Each flow gets its own address
  (`http://localhost:4010/_mflow/base+orders_empty`) through the launch argument `api` (web: URL query), so parallel flows
  do not mix data. The app reads it with the SDK's `MeatroFlow.apiBase(...)` / `apiBase('/api')`.
- Android: mflow runs `adb reverse` for the port; the debug build must allow cleartext to localhost. Web: the mock server sends CORS headers.
- An API without a mock is reported in the screen's error: `APIs without a mock: GET /me (add .mflow/mocks/base/GET me.json).`
- When the code is not enough to know the response: `mflow open <screen> --record <set>` or `mflow mock record <set>` records the real API
  into mock files.

How to write them: `skill/meatro-flow/references/mocks.md`.

## Screenshot versions and runs

Every `mflow capture` is a run (`R-20261207-103000`) that records the branch@commit, the devices and the result of
each screen. An image becomes a **new version** (v1, v2, …) only when it differs from the previous one by more than the threshold. The status
bar is ignored, so a different clock or battery does not create a version. A failed screen keeps its Maestro output (the failed step, the image when it stopped) and
says which button on which screen it got stuck on.

Images are in `.mflow/shots/` as lossless WebP, exactly one file per version:

```
shots/
  index.json                         # per screen: list of versions (v, hash, file, time, run, commit, % different)
  cart.webp                          # latest image, fixed path
  versions/cart/                     # earlier versions
    cart_20261207-120301_v001.webp   # <screen>_<capture time in UTC, like the run id>_vNNN.webp
```

Sorting by file name sorts by time. A task stores the hash of the image it was reported on, so *before/after* and `mflow diff` find the right
version through `index.json` whatever the file is called. PNG images from older versions can still be read and are converted to WebP at the next capture.

Settings (all optional):

```yaml
# .mflow/screens.yaml
app:
  shotIgnore: [{ x: 0, y: 0, w: 1, h: 0.045 }]   # areas ignored when comparing (default: the status bar)
  shotThreshold: 0.001                           # more than 0.1% of pixels differ = new version
  keepVersions: 5                                # versions kept per screen (versions an open task needs are always kept)
  keepRunArtifacts: 10                           # how many runs keep the logs of failed screens
```

```yaml
# .mflow/screens/home.yaml
shotIgnore: [{ x: 0, y: 0.1, w: 1, h: 0.25 }]    # moving banner, countdown…
```

### Free up space

`mflow clean` prints how much each item uses and what would be deleted; add `--yes` to delete. In the app: **Free up space…** on the
Runs page or next to the project on the Projects page. Images that an unfinished task needs for before/after are always kept. Finished EVD images and images
of screens removed from the map are deleted only if you select them.

## The pages

The app and the web viewer have the same pages and features. The web viewer's interface is still in Vietnamese only. Two other differences: in the browser you choose a source folder in a folder dialog (browsers
do not reveal the path of a dropped folder), and hosting can only be turned on while the app is open, because `mflow serve` does not keep the connection.
Use the **web viewer** when a computer cannot run the app, or for a quick look in the browser: with the app open go
to http://127.0.0.1:4610, otherwise run `mflow serve` and go to http://127.0.0.1:4600. They share the list of projects, stored in
`~/.config/meatro-flow/projects.json`; `mflow init` and `mflow serve` in an app folder add that app. If a server is already running on port 4600, `mflow serve`
in another app only adds the app to it. With `--jobs`, projects are captured one after another because they share the devices.

The activity bar on the left opens the pages (for **Agent** see *Desktop app*):

- **Screens, Map**: screens and the buttons between them. Click a screen and the path to it lights up (tick
  *Dim unrelated screens* to dim the rest), and the **Path** strip appears below: the screens that lead to it, the screens you can go to next with the button to press, and the other screens that also lead to it. Click
  a screen in the strip (or use ←/→) and the details change and the map moves to it, while the path you are following stays;
  double-click to follow that screen's path instead.
  A screen with states is a group with a purple outline, the states in a row.
- **Screens, Grid**: list by group with quick filters: changed in the last run, path errors, no screenshot yet, open tasks.
- **Tasks**: **Add task** (`Ctrl+N`, `N` in the browser) opens a form to choose a screen, write the text and mark an area if needed. A board with Open / In progress / In review / Done: drag to change the status, click a card for details, with the image cropped to the problem. There is also a **List**: one task per row,
  click a column header to sort, click the status to change it.
  In review: **Review** opens the image from when it was reported next to the new one; mark **Pass** or **Fail** with a reason;
  **Review all** goes through the whole column with ←/→.
  The app tells you whether the task's area has changed. Copy the list as Markdown to paste into Jira/Slack.
- **EVD**: a grid of images/videos added from the build being tested (choose files, drag and drop, `Ctrl+V`), grouped by build, screen,
  status, date or person. Click an image and drag to mark a bug, ←/→ for the next image. Video: pause at the bug and mark
  it on that frame. Bugs go straight to the task board.
- **Runs**: each run with its changed screens (before → after) and failed screens (failed step, image when it stopped, **Create task**).
- **Help**: every `mflow` command with examples to copy, what to say to an agent, shortcuts, and how to do each thing. With a search box.
- **Problems** (bottom panel, `Ctrl+J`): results of `validate --code` and the latest path errors.

Each screen's panel on the right has a strip of **screenshot versions**; click one to open the comparison: side by side, slide
or difference.

## Agents fixing tasks

Mark the problem area and click **Send to agent**: an agent connected through MCP gets the work right away. Or click the copy button and paste it into an agent.
An agent with only the CLI follows these steps:

```
mflow task N-1          # text + file:line + path + images
                        # .mflow/generated/tasks/N-1.crop.png  (only the area to fix)
                        # .mflow/generated/tasks/N-1.png       (the whole screen, red box)
# ... fix the code ...
mflow validate --code
mflow capture checkout --label "Fix N-1"   # recapture: creates a new version
mflow diff checkout     # see exactly what changed
mflow resolve N-1 "Added imePadding to the Column, the Place order button is no longer covered"
```

Every command that reads data has `--json` (`validate`, `path`, `notes`, `task`, `next`, `capture`, `note`, `resolve`, `runs`, `versions`, `diff`).
`mflow task` also returns the image from when it was reported (if the screen has been recaptured) and the `mflow diff` command to compare.
With `capture --json`, the Maestro log goes to stderr and stdout has only JSON.

## The data folder

"commit" below applies only to older projects that still keep `.mflow/` in the source.

```
.mflow/
  screens.yaml        # app settings, shared subflows (commit)
  screens/<id>.yaml   # one file per screen: buttons, transitions, states; subfolder = group (commit)
  mocks/<set>/*.json  # API mocks by set, written from the code that calls the API (commit)
  notes.yaml          # notes and tasks (commit)
  subflows/           # shared Maestro flows: sign-in, seeding (commit)
  shots/              # latest images + index.json (commit)
    versions/<screen>/ # earlier versions: <screen>_<YYYYMMDD-HHMMSS>_vNNN.webp, UTC (not committed by default, see .gitignore)
  qc/                 # EVD images/videos: images.yaml + files/ (commit if the team needs them; videos can be large)
  runs/               # R-*.json: result of each run (commit)
    R-*/<screen>/     # Maestro output of failed screens (not committed)
  generated/          # generated Maestro flows, task images, diff images (not committed)
```

## Source code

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

## Not in this version yet

On the roadmap: `mflow scan` (generate screens.yaml from the code), `verify` and
`explore` (check/discover transitions at run time), tappable areas on images,
and sync with Jira/GitHub Issues.
