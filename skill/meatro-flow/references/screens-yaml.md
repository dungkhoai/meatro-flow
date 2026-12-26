# Screen map syntax

Two kinds of files: `.mflow/screens.yaml` (app settings and shared subflows) and `.mflow/screens/<id>.yaml` (one file per screen).
See one screen without reading the whole map: `mflow show <id>`.

## `.mflow/screens.yaml`

```yaml
app:
  id: com.example.shop      # applicationId (Android) or bundle id (iOS). Required.
  name: Shop                # display name in the viewer
  platform: android         # android | ios
  root: home                # first screen shown when the app opens (after the splash). Required.
  clearState: true          # erase the app's data before every flow (default true)
  build: ./gradlew installDebug   # builds + installs the app; runs with capture --build or jobs from the viewer/--watch
  # platform: web + url: https://staging.example.com   → web app, captured in several headless browsers in parallel
  shotIgnore:               # areas ignored when comparing images, fractions 0..1 (default: the status bar)
    - { x: 0, y: 0, w: 1, h: 0.045 }
  shotThreshold: 0.001      # smallest share of changed pixels that makes a new version
  keepVersions: 30          # screenshot versions kept per screen (clean by hand: mflow clean)
  keepRuns: 50              # runs kept (runs/R-*.json); Maestro output of failed screens: keepRunArtifacts (10)
  timeout: 15000            # ms to wait for each screen (screens with a slow API); empty = Maestro's default
  retries: 1                # how many times a failed flow is retried (unreliable API); 0 = never
  launchArgs:               # passed to every launchApp (web: through the URL query); the debug build reads them with MeatroFlow.arg
    env: staging
  mock:                     # API mocks during capture (references/mocks.md); `mock: true` = defaults
    target: https://staging.example.com/api   # the real API, only for `mflow mock record`
    # arg: api   port: 4010   base: base   passthrough: false   host: <address the app uses to reach the computer running mflow>

subflows:                   # shared preparation steps (sign-in, sample data); screens that need one list it in requires
  login:
    file: subflows/login.yaml   # Maestro flow, path relative to .mflow/
    keep: true                  # the state survives reopening the app → runs only once per device in a capture run
    description: Sign in with the test account, ends on the home screen
  cart_has_item:
    seed: true                  # no UI taps: the app loads the data itself when opened with mflow_seed=cart_has_item (SDK)
  orders:
    shell: ./scripts/seed-orders.sh   # runs once per capture run on the computer running mflow (seeds the backend through its API)
  orders_empty:
    mock: true                  # the mock set .mflow/mocks/orders_empty/ goes on top of the base set when a screen needs this subflow
```

## `.mflow/screens/<id>.yaml`: one file per screen

Screen id = file name (snake_case); the code puts `screen_<id>` on the root view. Subfolders are allowed (`screens/account/login.yaml`):
the folder name is the default `group`. A screen's states are in the same file. Do not wrap it in an extra `<id>:` level.
Old repos that declare screens in the `screens:` block of screens.yaml can still be read; `mflow split [--by-group]` splits it into files.
An id may be declared in only one place.

```yaml
# .mflow/screens/<id>.yaml  (combined example: every field is optional except name)
name: Checkout          # what the user calls it, in the app's language
group: Shopping         # group/tab/module, used to filter and color in the viewer
description: ...        # optional
files:                  # code files that build the screen (used by --changed and validate --code)
  - app/src/main/java/.../CheckoutScreen.kt
requires: [login]       # subflows that run right after launchApp when the path goes through this screen
deepLink: shop://checkout   # with a deep link mflow opens it directly instead of tapping through many screens
ready: cell_order       # data from an API: wait for this element (list loaded) before tapping on / capturing
timeout: 20000          # ms, for this screen only (overrides app.timeout)
shotIgnore:             # areas of this screen whose content changes by itself (clock, moving banner, random numbers)
  - { x: 0, y: 0.1, w: 1, h: 0.25 }
actions:                # elements that navigate
  - id: btn_pay         # id attached in the code (mflowAction / android:id / accessibilityIdentifier)
    label: Place order  # text on the button, shown on the arrow in the map
    to: order_success   # id of the destination screen
  - id: cell_product
    label: Product
    to: product_detail
    steps:              # optional: replaces the default tapOn, written in Maestro commands
      - tapOn: { id: cell_product, index: 0 }
defaultState: Empty cart # optional: name of the state in the main image (default "Default")
states:                 # other states of the SAME screen (same screen_<id>), one image each
  has_item:             # full id: cart@has_item
    name: With items
    requires: [cart_has_item]   # different data: this state's own subflow
    ready: cell_cart_item       # element that exists only in this state (recommended)
    actions:                    # buttons that exist only in this state
      - { id: btn_checkout, label: Checkout, to: checkout }
  coupon_invalid:
    name: Invalid coupon
    from: has_item              # continue from another state (default: from the screen's main image)
    steps:                      # different interaction: Maestro commands run after reaching the screen
      - tapOn: { id: input_coupon }
      - inputText: WRONGCODE
      - tapOn: { id: btn_apply_coupon }
    ready: txt_coupon_error
```

## How mflow builds a path

1. Find the shortest path, starting from `app.root` (open the app) or from a screen with a `deepLink`.
2. Collect `requires` of every screen on the path and run them in order right after `launchApp`
   (`seed` goes with `launchApp.arguments.mflow_seed`, `shell` runs before the whole run).
3. Each step: run `steps` (or `tapOn: {id}`), then `assertVisible: {id: screen_<destination>}`.
   A state (`cart@has_item`) is a hidden step from its parent screen: run the state's `steps`, then wait for its `ready`.
4. `capture` adds `takeScreenshot` at the end. Generated flows are in `.mflow/generated/paths/`.

## Screens that get data from an API

By default mflow considers a screen reached when it sees `screen_<id>`, so a loading screen can be captured while it still shows a skeleton.

1. **Wait for the data.** The shortest way is the SDK: `Modifier.mflowScreen("orders", loading = state.isLoading)` (Compose),
   `.mflowScreen("orders", loading: vm.isLoading)` (SwiftUI). While loading, the id is `screen_orders__loading`, so Maestro
   waits by itself. If you cannot edit the code, declare `ready: <id of an element that exists only once data is loaded>` (first list item...).
   For a slow API raise the screen's `timeout` or `app.timeout`.
2. **Unreliable API.** A failed flow is retried `app.retries` times (default 1) with a clean app, capturing only the screens still
   missing. A screen that passes on retry is marked *flaky* on the Runs page and at the end of `capture`.
   Waiting too long for `ready` is reported separately: "the screen opened but its data did not finish loading".
3. **Fixed data so images do not drift.** If real data keeps changing, every run creates a new version. Choose:
   - **API mocks** (recommended): `app.mock` + `.mflow/mocks/<set>/*.json` files written from the code that calls the API; the set is chosen per
     state through a `mock` subflow. mflow starts the mock server during capture and passes its address to the app
     (`MeatroFlow.apiBase(...)`). See `references/mocks.md`.
   - A `shell` subflow that resets backend data before each run (when you must capture against a real/staging backend).
   - `shotIgnore` for areas that always change (clock, balance, banner).

## Skipping repeated steps (sign-in, sample data)

By default every flow opens the app with `clearState` and reruns every subflow in `requires`, so capturing 10 screens
signs in 10 times. Ways to avoid that, chosen per subflow:

| Declaration | When to use | How it runs |
|---|---|---|
| `keep: true` | The state survives closing and reopening the app (sign-in token) | The first flow on each device runs the subflow; later flows that need exactly that group of `keep` subflows reopen the app **without** clearState and skip it. mflow puts these flows next to each other. |
| `seed: true` (or `seed: <name>`) | The debug build can load the data itself | `launchApp: {clearState: true, arguments: {mflow_seed: "login,cart_has_item"}}`. The app calls `MeatroFlow.seed(...)` (SDK) at startup. No UI taps, and images stay clean because clearState still happens. On the web it goes through the URL query (`web.md`). |
| `mock: true` (or `mock: <set>`) | The data comes from an API and `app.mock` is on | Nothing extra runs: the flow's mock API address contains the base set + this set (`.../_mflow/base+orders_empty`). Cheapest: just JSON files. |
| `shell: <command>` | The data is on the backend | The command runs once for the whole run, before the app opens (`MFLOW_DEVICES`, `MFLOW_RUN` are in the env). If it fails, the screens that need it are reported as failed and the others are still captured. |

Prefer `seed` when you can edit the app's code (fastest, images identical to a separate run). `keep` needs no app changes, but
screens in the same session see data left by earlier flows (e.g. an order just placed), so mark `keep` only on
subflows that do not affect later screens. A flow that also needs a subflow without `keep` (or a `seed`) always uses clearState.

Android (Activity.onCreate, debug build):

```kotlin
if (BuildConfig.DEBUG && savedInstanceState == null) MeatroFlow.seed(intent) { name ->
    when (name) { "login" -> session.signInTestUser(); "cart_has_item" -> cart.add("DEMO-001") }
}
```

iOS (at startup, `#if DEBUG`): `MeatroFlow.seed { name in switch name { case "login": ...; default: break } }`.

## Screen states (empty, with data, error, searching...)

A screen often has several forms: empty list / with data, form with errors, nothing found, sub-tab,
edit mode. Declare them in the screen's `states:` instead of creating new screens: each state has its own image, versions,
tasks and capture result, and in the viewer they sit together in a row next to the main image.

**State or separate screen?** Same root view (same `mflowScreen`) that looks different: a state.
A dialog, bottom sheet or page with its own `mflowScreen`: a separate screen. The image of the screen itself (id = file name)
is the default state; name it with `defaultState`.

**Id:** `<screen>@<state>`, e.g. `cart@has_item`. Use it anywhere a screen id is expected: `mflow capture cart@has_item`,
`mflow open`, `mflow note cart@has_item "..."`, and `to:` of an action on another screen (a "View cart" button after adding an item
can point straight to `to: cart@has_item`).

**Ways into a state** (at least one is needed, otherwise validate warns that it is identical to the default):

| Declaration | Use when | What mflow does |
|---|---|---|
| `requires: [subflow]` | The state comes from data (empty / with items / expired) | Also runs that subflow (seed/shell/ui) at the start of the flow, then goes to the screen as usual |
| `steps: [Maestro commands]` | The state comes from acting on the screen (search, open a sub-tab, wrong input) | Reaches the screen, runs `steps`, waits for `ready`, captures |
| `from: <another state>` | Continue from another state | Enters that state first, then runs this state's `steps` |

**`ready`:** id of an element that exists only in this state ("Your cart is empty", an error line). Declare it whenever you can: all
states share `screen_<id>`, so without `ready` there is no guarantee that the image shows the right state. The parent screen's `ready` does
not apply to states, and when mflow only passes through the parent to enter a state it does not wait for the parent's `ready`
(an empty cart has no cart items).

**Inherited from the parent screen:** `group`, `files` (plus the state's own `files`), `shotIgnore` (added), `timeout`.
Not inherited: `deepLink`, `actions`, `ready`. A button that exists in only one state (Checkout when the cart has items) is declared
in that state's `actions`, so that the path to the destination goes through the state and brings the data it needs.

**Capturing:** `--all` and `--stale` include states; `mflow capture cart` captures only the default image. For the whole group
list them: `mflow capture cart cart@has_item cart@coupon_invalid`. States that differ only by interaction are captured in the same
flow as the parent screen (the app opens once); states with different data run in a separate flow. A failure while running a state's `steps`
is reported as `stuckAt.kind: state` ("reached the screen but could not enter the state").

## .mflow/notes.yaml

```yaml
notes:
  - id: N-1               # assigned by mflow
    screen: checkout
    element: btn_pay      # optional: id of the element with the problem
    region: { x: 0.03, y: 0.4, w: 0.94, h: 0.075 }  # optional: area marked on the image, fractions 0..1
    shot: 2e1e5397        # written by mflow: image version when the area was marked
    type: bug             # bug | design | copy | question
    status: open          # open | in_progress | review | done
    text: The keyboard covers the Place order button
    author: qa.lan
    created: 2026-12-07T09:12:00Z
```

`mflow capture` moves a screen's `open`/`in_progress` tasks to `review` when its image changes.
