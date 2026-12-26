---
description: Integrate Meatro Flow into the open Android/iOS/web app - create a project, add the SDK, declare the screens and navigation buttons from the code.
argument-hint: "[android|ios|web] [app id or url]"
disable-model-invocation: true
---

# Integrate Meatro Flow into this app

Arguments from the user: `$ARGUMENTS` (may be empty).

Run `mflow guide setup` and follow it step by step. If `mflow` says it is not on this computer, give the user the link to install the app and stop.
At the end suggest `/meatro-flow:capture --all` for the first capture (needs a device, erases the app's data) and `/meatro-flow:viewer` to see the map.
Reply in the language the user writes in.
