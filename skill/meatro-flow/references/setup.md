# Integrate Meatro Flow into this app

Goal: when done, `mflow validate --code` has no errors, and the viewer opens and shows all the main screens.
Before starting read only: `references/overview.md`, `references/screens-yaml.md` and the file for **the right platform**
(`references/android.md`, `ios.md` or `web.md`). Read `references/mocks.md` only when the user chooses API mocks.
Do not read the other references (capture, tasks): setup does not need them.

1. **Find the platform and app id.** Android: `applicationId` in `app/build.gradle(.kts)`.
   iOS: `PRODUCT_BUNDLE_IDENTIFIER` in the project. Web (`package.json` with react/vue/svelte/angular/next...):
   the dev server URL (port in `vite.config`, `dev` script) or staging. If there are several platforms or you are not sure, ask.
   If `.mflow/screens.yaml` already exists do not init again, go to step 3. If it still has a `screens:` block (old format),
   run `mflow split` to get one file per screen.
2. **Create .mflow:** `mflow init --platform <android|ios> --app-id <id> --name "<app name>"`,
   web: `mflow init --platform web --url <http://localhost:5173> --name "<app name>"`.
3. **Add the SDK** (a few lines, no dependencies):
   - Android Compose: copy `{SDK}/android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt`
     into the app module (keep the package `dev.meatroflow` or change it to the app's package).
   - iOS: add the Swift package at `{SDK}/ios` (local package), or copy
     `Sources/MeatroFlow/MeatroFlow.swift` into the target.
   - Web: copy `{SDK}/web/meatroflow.js` (and the `.d.ts` for TypeScript) into `src/`.
     How to attach ids per framework and seed through the URL query: `references/web.md`.
4. **Find the screens in the code.** Android: routes of `NavHost`/`composable(...)`, Activities/Fragments,
   `@Composable fun *Screen`, dialogs/bottom sheets with their own content. iOS: `NavigationStack`/`navigationDestination`,
   `.sheet`/`.fullScreenCover`, screen `View`s, UIViewControllers. Web: routes in React Router/
   `app/` or `pages/` of Next/Nuxt/SvelteKit, `vue-router`, Angular `Routes`; modals/drawers with their own content.
   A route with its own page gets `deepLink: /path`.
   List for the user: proposed id, name, files, group. **Ask them to confirm the list before editing code in bulk.**
5. **Attach ids and declare.** Each screen: `mflowScreen("<id>")` on the root view. Each button/tab/item that navigates:
   `mflowAction("<id>")` and a line in `actions:` with `to:` set to the destination screen. One file per screen,
   `.mflow/screens/<id>.yaml`. Above about 30 screens, use subfolders that follow the groups/modules of the code
   (`screens/<group>/<id>.yaml`, snake_case folder names; the folder is the `group`, so leave `group` out of the file); below that keep it flat.
   Work group by group: read the group's code → attach ids → write the group's screen files (and their mocks) → next group.
   Do not write the whole map at once or hold the code of every screen in your head at the same time. Screens that need sign-in or data:
   `requires:` + a subflow in `.mflow/subflows/` (ask for a test account, never invent a password).
   Declare `deepLink` for screens that have one.
   Screens with different UI branches (empty view, error view, no search results, form errors): declare the screen's `states:`
   (`requires`/`steps` + `ready`) and attach an id to the element unique to each branch. List the states you find
   along with the screens in step 4 so the user can choose which ones to capture.
   Screens that load data from an API: pass the loading state to `mflowScreen(..., loading = ...)` (or `ready:` without
   the SDK) so they are not captured while loading.
   **Sign-in / sample data:** ask the user, then choose per subflow: sign-in survives reopening the app →
   `keep: true`; you may edit the debug build's startup code → `seed: true` + `MeatroFlow.seed` (fastest);
   data on the backend → `shell:`. Details in `references/screens-yaml.md` and `references/android.md` / `ios.md`.
   **API mocks** (ask the user whether to capture with fixed data; recommended when screens call APIs): enable `app.mock`,
   put the SDK's `apiBase(...)` where the API client is created (debug build), then **while reading each screen's code** write
   `.mflow/mocks/base/<METHOD> <path>.json` from that screen's API calls and models/DTOs; a state that needs different data
   (empty, error) has its own set + a `mock: true` subflow. Do not call the real API to get data. How to write them:
   `references/mocks.md`.
6. **Check:** `mflow validate --code` (this time you do need to see everything), fix until there are no errors. Report the remaining warnings and why.
7. **Build & install for capturing:** ask for the command that builds and installs the app (e.g. `./gradlew installDebug`) and write it to `app.build`.
8. Finish: summarize how many screens/buttons are declared, suggest `mflow capture --all` for the first capture
   (needs a device, erases the app's data) and the Meatro Flow app to see the map.
