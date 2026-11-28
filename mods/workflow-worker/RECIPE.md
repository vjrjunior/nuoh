# Workflow worker

An unseen helper of the [Workflows](../workflows/RECIPE.md) view. It turns what a workflow's Notify step sends into Herdr's own notifications, each one once, and a click on one opens the Workflows view.

![Workflow worker](preview.png)

## What you see

Nothing of its own: a floating block that draws an empty `div()`. What it makes are Herdr's toasts, drawn by the layout's toast mod:

- a Notify step's notification, with the title the step gives (the workflow's title when it gives none), its text and its level (info, success, warning or error);
- for notifications sent while Herdr was closed, from the last day, one toast: the step's own text with "(sent while Herdr was closed)" when there is one, or "3 workflow notifications" with "Sent while Herdr was closed: Morning brief, Nightly".

## How it behaves

- When it starts, it reads every run's `notices.json` once. Then it waits on the runs folder with `watchFolder` and reads only the `notices.json` files a change names; when the whole folder changed, or the watch fails (it waits 5 s then), it reads them all again.
- A notification up to an hour old is shown as it is; one from the last day joins the single late toast; an older one is never shown. Each one is shown once: the ids it has dealt with, the newest 300, are kept in `localStorage`.
- A toast's click runs `layout.select` with the `open` prop, the views stack and the Workflows view.
- Two copies (a reload, a second block) never show a notification twice: before reading, a copy takes a 30 s lease in `localStorage`, which copies of a mod with the same props share, and a copy whose lease another holds does nothing.

## Built from

- **`recipes/workflows.ts`** (`workflows-view`) installs it as `nuoh-workflow-worker` and adds `{ id: "workflow-worker", content: { mod: "workflow-worker", props: { repo, bun, open: { stack: "views", child: "workflows" } } }, edge: "left", align: "end" }` to the layout's `floating`. `mod.json` is `{ "place": "none" }`.
- **`main.js`:** `init` asks `<bun> <repo>/scripts/workflow.ts paths` for the runs folder, then reads and watches it. **`logic.js`**, pure: the lease, which notices to show now, together or never, the late toast's text, the kept ids, and which changed paths are notices.
- **`herdr`:** `exec`, `readTextFile`, `watchFolder`, `fs/promises` `readdir`, `notify`, `props`, `checking`, and `localStorage`.
- **The runner** writes `notices.json` in the run's folder: a list of `{ id, title, body, level, node, at }`, one per Notify step that ran, the id carrying the run, the step, its attempt and its pass.

## Watch out

- `notify` needs the window: a notification sent while Herdr was closed waits in its run's folder until the worker starts.
- `setShared` would redraw every mod on each lease renewal, so the lease and the kept ids live in `localStorage`.
- `herdr-app check` runs `init` for real: it returns before any command when `checking()` is true.

## Done when

- A workflow with a Notify step, run from the view, shows one toast with the step's title and text; a click on it shows the Workflows view.
- Applying the layout again, or reloading the mod, shows no notification a second time.
- A notice written to a run's `notices.json` an hour and a half ago shows as one late toast.
