# Workflow worker

An unseen helper of the [Workflows](../workflows/RECIPE.md) view. It starts the runs a workflow's triggers ask for, a schedule's slot, an agent finishing, a new file, and keeps the webhook listener running, and it turns what a workflow's Notify step sends into Herdr's own notifications, each one once; a click on one opens the Workflows view.

![Workflow worker](preview.png)

## What you see

Nothing of its own: a floating block that draws an empty `div()`. What it makes are Herdr's toasts, drawn by the layout's toast mod:

- the runs it starts, each a new tab in the space of its trigger's folder, as a run started from the view;
- "Brief" with "Missed 3 scheduled runs while Herdr was closed." (warning) when a schedule's slots went by, and an error toast when a trigger couldn't start a run;
- a Notify step's notification, with the title the step gives (the workflow's title when it gives none), its text and its level (info, success, warning or error);
- for notifications sent while Herdr was closed, from the last day, one toast: the step's own text with "(sent while Herdr was closed)" when there is one, or "3 workflow notifications" with "Sent while Herdr was closed: Morning brief, Nightly".

## How it behaves

- **Triggers:** it reads the workflow files, its folders' too, when it starts and again when `watchFolder` reports a change in the workflows folder, and keeps every trigger of the ones that parse; a repository's workflows come from `workflow sources --json`, only the trusted ones, never their webhooks, and fire with `--file`.
- **Schedule:** every 5 s it decides each schedule with `lib/schedule.js`: a new or changed schedule is armed on its next slot without firing; a slot that came runs, once, when it is at most `late` old (2 h), and the others since it are missed; the next slot is armed. The slots are written to `localStorage` before any run starts. Missed slots post one warning and go into the shared `workflows.triggers` (`{ "<workflow>/<step>": { missed, at } }`), which the canvas shows on the node, until a run on time. Its `listener` key is the one that isn't a trigger: the worker never drops it as stale, and clears it when no workflow has a webhook.
- **Agent event:** every 2 s it compares `agents()` with what it saw last: the first look only sets where each agent is. An agent that stops working (done, or idle while you look) finished, one that turns blocked needs you, one that turns idle from anything but done went idle. A change starts the run of each event trigger whose kinds, program (`program.key`, `program.name` or `app`), folder (its pane's `cwd`) and title match, at most once per agent and trigger in 10 s, never for a terminal labelled `nuoh.workflow`.
- **File:** it lists each watched folder when it starts (those files are seen), waits on `watchFolder`, and 3 s after the last change starts one run per new name that still exists, matches the pattern and isn't a dotfile.
- **Firing** is `<bun> <repo>/scripts/workflow.ts run <name> --trigger <step> --event <json> --json`. Exit 3 means the trigger's last run still goes: nothing happens. Another failure is an error toast.
- **Webhook:** while a workflow has a webhook, it keeps one terminal running `workflow.ts listen --port <port> --workflows <folder> --runs <folder>`, started with `hc run --bg --no-parent` and labelled `nuoh.workflow-listener=<port>`, outside every space; it tries again at most once a minute, and ends it with `hc kill` when no workflow has one.
- When it starts, it reads every run's `notices.json` once. Then it waits on the runs folder with `watchFolder` and reads only the `notices.json` files a change names; when the whole folder changed, or the watch fails (it waits 5 s then), it reads them all again.
- A notification up to an hour old is shown as it is; one from the last day joins the single late toast; an older one is never shown. Each one is shown once: the ids it has dealt with, the newest 300, are kept in `localStorage`.
- A toast's click runs `layout.select` with the `open` prop, the views stack and the Workflows view.
- Two copies (a reload, a second block) never fire a trigger or show a notification twice: before acting, a copy takes a 30 s lease in `localStorage`, which copies of a mod with the same props share, and a copy whose lease another holds does nothing.

## Built from

- **`recipes/workflows.ts`** (`workflows-view`) installs it as `nuoh-workflow-worker` and adds `{ id: "workflow-worker", content: { mod: "workflow-worker", props: { repo, bun, open: { stack: "views", child: "workflows" } } }, edge: "left", align: "end" }` to the layout's `floating`. `mod.json` is `{ "place": "none" }`.
- **`main.js`:** `init` asks `<bun> <repo>/scripts/workflow.ts paths` for the folders and the webhook port, then reads and watches them, with a 5 s timer for schedules and a 2 s one for agents. **`logic.js`**, pure: the lease, which notices to show now, together or never, the late toast's text, the kept ids, which changed paths are notices, the triggers of a set of workflows, agents' changes and which events match, name patterns and new files. `lib/schedule.js` decides the slots, `lib/workflow-check.js` parses the files.
- **`herdr`:** `exec` (the workflow command and `hc`), `readTextFile`, `watchFolder`, `fs/promises` `readdir`, `agents`, `panes`, `terminals`, `home`, `notify`, `shared`, `setShared`, `props`, `checking`, and `localStorage`.
- **The runner** writes `notices.json` in the run's folder: a list of `{ id, title, body, level, node, at }`, one per Notify step that ran, the id carrying the run, the step, its attempt and its pass.

## Watch out

- `notify` needs the window: a notification sent while Herdr was closed waits in its run's folder until the worker starts. So do the triggers: nothing fires while the window is closed, and `herdr-app ls`, which a run needs to find its space, answers only then.
- An agent event is read from `agents()` on a timer, not in `render`, which must not start runs.
- `watchFolder` is local only and reads under the home folder; a file trigger's folder elsewhere can't be listed.
- `setShared` would redraw every mod on each lease renewal, so the lease and the kept ids live in `localStorage`.
- `herdr-app check` runs `init` for real: it returns before any command when `checking()` is true.

## Done when

- A workflow with a Notify step, run from the view, shows one toast with the step's title and text; a click on it shows the Workflows view.
- Applying the layout again, or reloading the mod, shows no notification a second time.
- A notice written to a run's `notices.json` an hour and a half ago shows as one late toast.
- A schedule two minutes ahead starts a run in its folder's space when its slot comes, and "by schedule" shows in the Runs drawer.
- `curl -X POST http://127.0.0.1:7781/hook/<workflow>/<secret> -d '{"pr":"42"}'` answers 202 and starts a run with that input.
- A Claude finishing in a watched folder starts the event's run; a file saved into a watched folder starts the file's run.
