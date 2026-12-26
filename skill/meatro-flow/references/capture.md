# Capturing, opening screens, reading results

## Running

- After editing code: `mflow capture --stale --build --label "<what you just did>"`. `--stale` captures only screens that need it
  (the code or declaration file changed after the last capture, no image yet, failed last run, a task reported fixed);
  `--build` runs `app.build` (build + install) first. For specific screens: `mflow capture <id...>`; `--all` recaptures everything.
- Preview what would be captured: `mflow capture <arguments> --dry-run` (which screens, grouped into which flows; does not run Maestro).
  Do not use `mflow graph` for this: it prints the JSON of the whole project.
- Screens along the way are captured in the same flow, and a run calls Maestro only once per device: put the screens in one command, do
  not run capture screen by screen. For a screen with states, `mflow capture cart` captures only the main image; list `cart@has_item ...` as well.
- `mflow open <id>` runs to the screen and stops so the user can use the app (with `app.mock` the mock server runs until Ctrl+C).
- When the user is running `mflow serve --jobs`, captures can be started from the viewer; do not run in parallel on the same device.

## Devices and permission

- Android `adb devices`, iOS `xcrun simctl list devices booted`. If there is no device, say which command to run; do not skip it
  silently. Several devices: `--devices auto`.
- Capture/open **erases the app's data** (`clearState`): ask the user once per session before the first run, and say which device.
- Web (`platform: web`): headless browser, no device needed, but the dev server/staging at `app.url` must be running
  (`curl -sI <app.url>`); `--workers N` captures in parallel. Seeds, `launchArgs` and the mock address go through the URL query (`?mflow=1&...`).

## Reading results

The command ends with a summary line and one line per screen (`✓ x: v2 → v3 (1.2% of pixels differ)`, `✗ y: <reason>`).
Details: `mflow runs <R-id>` (add `--json` to get `failure`).

| Reason / field | Meaning | Fix |
|---|---|---|
| `tapOn` failed, "Stuck when tapping X on screen Y" | Button id missing or changed | Attach the id again in the code, or edit `actions` in the screen's file |
| "Screen X not found after tapping Y" (`assertVisible screen_x`) | The tap did not lead to screen x | Wrong `to`, missing subflow in `requires`, missing `mflowScreen` |
| `stuckAt.kind: state` | Reached the screen but the state's `steps` failed | The id of an input/button in `steps` is wrong or has changed |
| `stuckAt.kind: ready`, "its data did not finish loading" | The screen opened but the API did not answer or failed | Open the image taken when it stopped (loading or an error?); if slow raise `timeout`, do not touch the button |
| "APIs without a mock: GET /x (add .mflow/mocks/…)" (`mockMisses`) | The app called an API without a mock file | Read the calling code and the model, write exactly the suggested file (`mocks.md`), recapture |
| "Could not open <app.url>" (web) | The dev server is not running | Ask for the dev server command, start it, recapture |

`failure.shot` is the image taken when it stopped (in `.mflow/runs/`): always open it before drawing a conclusion.

- *Flaky* (`retried: true`, no failure): failed the first time and passed on retry, usually a slow API or a random error. Tell the
  user which screen, suggest `timeout`/`ready` or fixed data (API mocks). Do not treat it as a UI bug.
- Sign-in repeated in every flow makes a run slow: suggest `keep: true` or `seed: true` for that subflow.

## Changed images

`mflow diff <screen>` compares the previous version with the current one: share of pixels that differ, boxes around changed areas, a diff image (red = different). Open the diff image to
make sure the change is in the right place and nothing else broke. If an image always "changes" because of a clock, a moving banner or random numbers: add
`shotIgnore` for that area in the screen's file. If the whole screen changes because the API data differs each time: use API mocks (`mocks.md`), do not
cover the whole screen with `shotIgnore`.
