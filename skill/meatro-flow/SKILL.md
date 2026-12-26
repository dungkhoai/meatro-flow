# Meatro Flow

This repo uses Meatro Flow: every screen has a fixed id, every button that navigates is declared in the screen map
(`.mflow/`), and `mflow` builds the Maestro path to any screen by itself and takes the screenshot.
The map is only right when code and map change together. Your job is to keep them in step
within the same change, not to leave it for someone else.

The map is split into files so you only read the part you need:
- `.mflow/screens.yaml`: only `app` and `subflows` (short).
- `.mflow/screens/<id>.yaml`: one screen and all its states (id = file name, subfolder = group).
- `.mflow/mocks/<set>/*.json`: API mocks (`references/mocks.md`).

**Do not read all of `screens/` or `mocks/`** (large apps have hundreds of screens). To learn about screen X run `mflow show X`:
declaration file, path, which screens lead to it, buttons, states, the APIs and mock files it used in the last capture,
screenshot, tasks; then open only those files. Find a screen by its code file:
`grep -rl "CheckoutScreen" .mflow/screens`. What leads to X: `grep -rln "to: X\b" .mflow/screens`. List of ids: `ls -R .mflow/screens`.
Old repos that still have a `screens:` block in screens.yaml keep working; suggest running `mflow split` once to split it.
Full syntax: `references/screens-yaml.md`.
Code samples: read only the file for the platform in use (`app.platform`): `references/android.md`, `ios.md` or `web.md`.
Read a reference when you need it, not all of them up front.

## Creating a new screen

1. Choose a snake_case English id that says what the screen is: `checkout`, `order_detail`, `edit_profile`.
   No numbers and no class names (`screen2`, `CheckoutActivity`).
2. Attach the id to the root view of the screen:
   - Compose: `Modifier.mflowScreen("checkout")` on the outermost composable of the screen.
   - View XML: `android:id="@+id/screen_checkout"` on the root layout.
   - SwiftUI: `.mflowScreen("checkout")` on the outermost view.
   - UIKit: `mflowScreen("checkout")` in `viewDidLoad`.
   - Web: `<main {...mflowScreen('checkout')}>` (React; Vue `v-bind`) with `sdk/web/meatroflow.js`. The SDK sets the HTML
     `id` attribute, because Maestro web reads `id` before `aria-label` and `data-testid`. Each route is a screen.
   Dialogs, bottom sheets, modals and full-screen pages inside a tab all count as separate screens.
   A screen that loads data from an API (has a loading/skeleton state): pass that state to
   `mflowScreen("orders", loading = state.isLoading)` / `.mflowScreen("orders", loading: vm.isLoading)` /
   in UIKit call `mflowScreen("orders", loading: false)` again when the data arrives. View XML has no SDK, so declare
   `ready: <id of an element that exists only once data is loaded>` in the screen's file.
3. Create `.mflow/screens/<id>.yaml`: `name` (display name in the app's language, what the user calls it), `group`, `files` (every
   code file that builds the screen, relative to the app root), `requires`, `deepLink` if there is one, and `actions`. Do not wrap
   it in an extra `<id>:` level. Where to put the file: if the repo already uses subfolders (`ls .mflow/screens`), use the folder of
   the group/module (`mflow show <screen in the same group>` tells you the folder); the subfolder is already the group, so leave out `group`. If the
   repo is still flat and has more than about 30 screens, suggest splitting into folders by group (`git mv`; ids do not change because the id is the file name).
4. Add an action to the file of the **source screen** pointing to the new screen. If no screen leads to it and it has no deep link,
   the new screen is "unreachable" and cannot be captured.

## Adding or changing an element that navigates

- Attach an id with a prefix for its kind: `btn_` button, `tab_` tab, `cell_` list item, `menu_` menu row,
  `link_` text link, `card_` card, `fab_` floating button, `input_` input field (used in subflows).
  Compose `Modifier.mflowAction("btn_pay")`, XML `android:id="@+id/btn_pay"`,
  SwiftUI `.mflowAction("btn_pay")`, UIKit `payButton.mflowAction("btn_pay")`,
  web `<button {...mflowAction('btn_pay')}>` (custom components must pass `id` down to the DOM element).
- Declare it in `actions` of the screen that contains it: `{ id: btn_pay, label: Place order, to: order_success }`.
  `label` is the text the user sees on the button.
- Repeated list items share one id (`cell_product`) and declare `steps` to pick the first one:
  `steps: [ { tapOn: { id: cell_product, index: 0 } } ]`.
- When the interaction is not a single tap (swipe, type then tap, wait), write `steps` with Maestro commands.
- The system back button and the toolbar back button do not need to be declared.
- When a button's destination changes, edit `to`. When a button is removed, delete its action.

## When a screen has conditions (sign-in, data)

If a screen needs sign-in, data (items in the cart), a system permission or a feature flag, add the subflow's name
to `requires`. Subflows live in `.mflow/subflows/*.yaml` and are declared in `subflows:`.
If no subflow fits, write a new one with Maestro commands. Never put passwords or real data in a
subflow: use `${MAESTRO_TEST_...}` variables and ask the user for test values when needed.

A screen that gets data from an API: pass the loading state to the SDK (`mflowScreen("orders", loading = ...)`) or declare
`ready: <id of an element that exists only once data is loaded>` so it is not captured while loading; add `timeout` for a slow API.
A screen reported as *flaky* or "data did not finish loading" in `mflow runs` means a slow/failing API, not a broken button.

To avoid repeating a step in every flow: if sign-in survives reopening the app, add `keep: true`; if the debug build can load
test data, use `seed: true` (put `MeatroFlow.seed` in the startup code, see references/screens-yaml.md);
if the data is on the backend, `shell: <command>`. Suggest `seed` only when you may edit the app's startup code.

## When a screen calls an API: write the mock while reading the code

If the repo enables `app.mock`, the app calls mflow's mock server during capture, with data from `.mflow/mocks/<set>/*.json` (committed with the
repo). When you declare or edit a screen that calls an API, **write the mock file in the same change, from the code you just read**: the API call
(Retrofit, URLSession, fetch, axios…) gives method + path, the model/DTO gives `body` (field names as serialized, every
required field, realistic and fixed data). Do not run the app or call the real API to get data, and do not rebuild mocks for each capture.

- Shared data goes in `mocks/base/`. A state that needs different data (empty, 500 error) has its own set holding only the APIs that differ,
  a subflow `<set>: { mock: true }`, and `requires` on that state.
- When an API changes, edit its mock at the same time (`mflow show <screen>` tells which mock files a screen uses). During capture, an API without a mock is
  reported together with the file to write.
- Record from the real API (`mflow mock record`) only when the code is not enough to know the response and the user agrees.
- How to write them, samples, `apiBase` in the SDK: `references/mocks.md`.

## When one screen has several UI states

When a screen looks different depending on data or interaction (empty list / with data, load error, nothing found,
form with errors, sub-tab, edit mode), declare `states:` in that screen. Do **not** create a new screen or add
a second `mflowScreen`. Each state has the id `<screen>@<name>` (e.g. `cart@empty`), its own screenshot and tasks, and is shown
in the same row as its screen in the viewer. Details: "Screen states" in `references/screens-yaml.md`.

- Every state needs a way in: `requires` (data, usually a `seed` subflow), `steps` (Maestro commands acting
  on the screen), or `from` (continue from another state).
- Attach an id to an element that exists only in that state (`txt_cart_empty`, `txt_coupon_error`) with `mflowAction(...)` /
  `android:id` / `accessibilityIdentifier`, then declare `ready: <id>`.
- A button that appears in only one state goes in that state's `actions`, not in the parent screen's.
- When you add a UI branch to a screen (empty view, error view, conditional banner), add the matching state
  in the same change. When you remove the branch, remove the state.
- For a task attached to a state (`screen: cart@has_item`), change only that state's UI and recapture exactly that id.

## Renaming or deleting a screen

- Avoid changing the id of an existing screen, because images, notes and history follow the id. If you must, change together:
  the code (`mflowScreen`), the file name `.mflow/screens/<id>.yaml`, every `to:` that points to it (listed under "Reached from" in
  `mflow show <id>`), and `screen:` in `.mflow/notes.yaml` (including tasks of its states `<screen>@...`).
- Deleting a screen: delete its file and every action that points to it. If the screen has open notes, tell
  the user before deleting.

## Checks before you finish

`mflow validate <the screens you edited> --code`: prints every error in the whole map (deleting/renaming a screen can break others) but only
the warnings of these screens, so you do not re-read old warnings of the whole app. Each line names the screen's declaration file: edit
that file. Fix every **error** and the warnings your change caused. Run `mflow validate` without arguments only when the
user wants to see everything.

## Capturing and opening screens

- After editing code: `mflow capture --stale --build --label "<what you just did>"` (only screens that need it, builds first).
  Preview: add `--dry-run`. Put several screens in one command, do not run screen by screen. `mflow open <id>` opens the app at a screen.
- Capture/open **erases the app's data** on the device: ask the user once per session before the first run, and run only when there is
  a device (web: the dev server at `app.url` is running). If there is none, tell the user which command to run.
- Reading results, failed screens, flaky screens, changed images: `references/capture.md`.

## Notes and tasks

- The user reports a problem on a screen: `mflow note <id> "<text>" --element <button id> --type bug|design|copy|question`.
- You are asked to fix a task (`N-1`, "Copy for agent", "do the open tasks"): follow `references/tasks.md`.
  When fixed run `mflow resolve`; never set `done` yourself.

## Answering questions about navigation

Answer "how do I get to screen X", "which screen does button Y open" from `mflow show <id>` and `mflow path <id>`,
do not guess from the code. If code and map disagree, say so and suggest a fix.
To see the whole map run `mflow serve` (web viewer at http://127.0.0.1:4600, choose a project on the first page).
