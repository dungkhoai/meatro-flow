---
description: Open Meatro Flow in the browser - screen map, task board, bug evidence, runs; --jobs to start captures from the page.
argument-hint: "[--jobs] [--watch] [--port 4600]"
disable-model-invocation: true
---

# Open the web viewer

Arguments: `$ARGUMENTS`.

1. If the Meatro Flow R app is open it already serves the viewer: when `curl -s localhost:4610/api/projects` answers, run
   `mflow projects add .` (if the app is not in the list), then give the link http://localhost:4610/p/<id>/. No other server is needed.
2. Otherwise run in the background from the app folder: `mflow serve $ARGUMENTS` (default port 4600). If a server is already on that port the command
   adds the app to it. The server runs until the user stops it.
3. With `--jobs`/`--watch`: say clearly that "Recapture" controls the device and erases the app's data; `--watch` captures
   whenever a screen's code file is saved (builds first if there is an `app.build`). Never add these two flags yourself.
4. Give the link http://localhost:<port>/p/<id>/ (printed when the server starts); http://localhost:<port>/ lets the user choose another project.

Reply in the language the user writes in.
