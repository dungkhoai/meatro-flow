---
description: Summary of the app's Meatro Flow state - tasks open/in review, screens that need recapturing, path errors in the last run, warnings in the screen map.
disable-model-invocation: true
---

# State of screens and tasks

Run `mflow status` (reads data, does not touch a device). It prints a short summary: last run and
failed screens, tasks in review, open tasks, screens to recapture with reasons, map errors. Do not run `mflow graph`,
`notes --json` or `runs --json` to build a summary (they print data of the whole project). For details of a failed screen use
`mflow runs <R-id>` or `mflow show <screen>`.

Answer briefly, in this order:

1. Path errors in the last run (which screen, stuck at which button).
2. Tasks in review and open tasks, by screen, with who reported them.
3. Screens to recapture and why.
4. Errors/warnings of `validate --code`.

End with the most useful next command: `/meatro-flow:fix next`, `/meatro-flow:capture`, `/meatro-flow:viewer`.
Reply in the language the user writes in.
