# Meatro Flow conventions

These conventions apply to every app that uses Meatro Flow. They let the tool know which screen it is on and
which button opens which screen, and reach any screen by itself with Maestro.

## 1. Screen ids

- Every screen has a snake_case English id that says what it is: `checkout`, `order_detail`.
  Web apps: each route/page is a screen; the id is the HTML `id` attribute (SDK `sdk/web`), not only `data-testid`.
- The screen's root view has the id `screen_<id>`:

| Platform | How to attach it |
| --- | --- |
| Android Compose | `Modifier.mflowScreen("checkout")` |
| Android View XML | `android:id="@+id/screen_checkout"` on the root layout |
| iOS SwiftUI | `.mflowScreen("checkout")` |
| iOS UIKit | `mflowScreen("checkout")` in `viewDidLoad` |

- Dialogs, bottom sheets, sheets and full-screen pages inside a tab are separate screens.
- An id in use does not change. Images, notes and history all follow the id.

## 2. Ids of elements that navigate

| Prefix | Used for |
| --- | --- |
| `btn_` | button |
| `tab_` | bottom/top tab |
| `cell_` | list item (every item has the same id, picked by `index`) |
| `menu_` | menu row, settings row |
| `link_` | text link |
| `card_` | tappable card |
| `fab_` | floating button |
| `input_` | input field (used in subflows) |

Attach them with `mflowAction("btn_pay")` (Compose, SwiftUI, UIKit) or `android:id` (XML).

## 3. Declaring in the map

Every screen and every transition is declared. `screens.yaml` holds the app settings and subflows; each screen
(with its states) is one file, `screens/<id>.yaml`, optionally in subfolders by group. Code and the
screen's file change together. Syntax: `skill/meatro-flow/references/screens-yaml.md`.

## 4. States and test data

- A screen that needs sign-in or data declares `requires` and has a subflow in `subflows/`.
- Use a fixed test account for dev/staging; pass the password through `MAESTRO_TEST_*` variables, never commit it.
- Debug deep links that seed data (add an item to the cart, create a sample order) and open deep screens directly are recommended.
- A screen with several forms (empty / with data / error / nothing found) declares `states:` in the screen, not a new
  screen. State names are snake_case (`empty`, `has_item`, `load_error`), the full id is `<screen>@<name>`. An element that exists in
  only one state (empty view, error line) has its own id so `ready` can be declared.

## 5. Stable images

- Turn off animations on the capture device (Android: `adb shell settings put global animator_duration_scale 0`, and the same for `window_animation_scale` and `transition_animation_scale`).
- Fix the language, time zone and test data. Hide or fix content that changes all the time (clock, ads).

## 6. Checks

`mflow validate --code` has no errors before merging. Running it in CI is recommended.
