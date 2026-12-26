---
description: Recapture app screens with Maestro - by default only the screens that need it; accepts screen names, --stale, --all, --build.
argument-hint: "[screen...] [--stale] [--all] [--build] [--label \"...\"]"
disable-model-invocation: true
---

# Recapture screens

Arguments: `$ARGUMENTS`. If empty use `--stale` (only screens that need recapturing).

How to run, ask permission for the device and read the results: `mflow guide capture` (read it first).

1. Preview: `mflow capture <arguments> --dry-run` (which screens, grouped into which flows). `--stale` also prints the reason for each screen.
   If there are no screens, say so and stop. Do not use `mflow graph` for this (it prints the JSON of the whole project).
2. Check the device (Android/iOS) or the dev server at `app.url` (web). If it is missing, say which command to run.
3. Ask permission once per session (capturing erases the app's data) and say which device.
4. If the code was just edited and the app on the device was not rebuilt, add `--build` (needs `app.build` in the project's `screens.yaml`;
   if it is not there, ask for the build command and write it in).
5. Run `mflow capture <arguments> --label "<what you just did>"`. Run in the background if there are many screens. Several devices: `--devices auto`.
   For "all states" of a screen, also list the ids `<screen>@<name>` (`mflow show <screen>` lists them).
6. Report: changed screens (vN → vM, % different), new screens, failed screens with the reason and how to fix them from the table in the guide,
   flaky screens. For a screen that changed unexpectedly: `mflow diff <screen>` and open the diff image.

Reply in the language the user writes in.
