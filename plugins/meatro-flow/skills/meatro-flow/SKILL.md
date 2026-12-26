---
name: meatro-flow
description: Keep the Meatro Flow screen map in step with the code of a native Android/iOS app or a web app. Use when creating, editing, renaming or deleting a screen, page/route, dialog, bottom sheet or modal; when adding or changing a button, tab or list item that navigates; when changing navigation, a deep link or the conditions to enter a screen (sign-in, data); when the user reports a problem or wants a note on a screen; when screenshots need recapturing, the app should open at a screen, or someone asks "how do I get to screen X". Only for apps that already have a Meatro Flow project - the code has mflowScreen/mflowAction, the repo has .mflow/, or `mflow where` prints a folder.
---

# Meatro Flow

1. Run `mflow where` in the repo to find the project's data folder.
   - It says the folder is not in any project: this app does not use Meatro Flow, ignore this skill and carry on. If the user
     wants to integrate it, point to `/meatro-flow:setup`.
   - It says there is no `mflow` command: give the user the install link from the message, do not install it yourself.
2. Run `mflow guide overview` and follow it. Read it once per session, before editing screens or the map.
3. Read the other topics only when you need them:

| Task | Command |
| --- | --- |
| Syntax of screen files, states, subflows | `mflow guide screens-yaml` |
| Code samples for attaching ids | `mflow guide android`, `ios` or `web` |
| API mocks | `mflow guide mocks` |
| Capturing, reading failures, flaky screens | `mflow guide capture` |
| Fixing an assigned task | `mflow guide tasks` |

If this session has Meatro Flow's MCP tools (`find_screens`, `show_screen`, `capture`…), use the tools instead of the commands and get the guide with
the `guide` tool. Reply in the language the user writes in.
