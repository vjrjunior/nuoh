# Install nuoh

For an agent asked to install this layout on someone's machine. It adds one layout to herdr-app, `nuoh`, and the `vjr` theme. The person's own layouts, keys and settings stay as they are.

This repo is not installed by copying `layouts/` and `mods/`, as Herdr's guide describes for shared layouts: its mods are built on the machine, from the Herdr installed there, by `bun run apply-layout`. Follow these steps instead.

## 1. Check

```sh
herdr-app --version    # the Herdr app, installed and on PATH
bun --version          # https://bun.sh
git --version
```

If one is missing, say which and stop: installing Herdr or Bun is the person's call. Built and tested on macOS with herdr-app 0.1.20.

## 2. Tell the person what it runs

Before installing, tell them this, as Herdr's guide asks. Mods are trusted code that runs with their permissions. Five parts touch the network: Usage limits, which has `claude` and `codex` ask their providers for the account's limits, Checks, which reads the open branches' pull requests and their logs through `gh api`, Git Graph through git, a workflow's Comment step through `gh api` (and an extra's comment target, as its own command does), and the webhook listener, which takes connections from this computer only.

| Part | Runs | Reads outside its folder |
|---|---|---|
| Spaces | `git` in each repository a space is in | each repository's git folder, which it watches |
| Files | `sh`, `git`, `find` (in a folder outside git), `open`, or the configured editor | the files of the focused pane's repository, which it watches |
| Markdown viewer | `open` for links, or the configured editor | the file it shows, its folder (watched), and the files it links to |
| Go to | `hc read` on the selected agent's terminal, `hc keys` when the person approves or interrupts it | nothing |
| Go to file | `sh`, `git`, `find`, `test`, `open` or the configured editor | the names of the repository's files |
| Equalize panes | `hc connect` | Herdr's layout of spaces and panes |
| Markdown picker | `hc read` on the terminal, `sh`, `git`, `ls` | which of the paths on the terminal's screen exist |
| Changes | `git` in the focused repository, also on another machine (it stages and commits when the person asks), `gh api` for a failed check's log when the person opens or sends it, `hc send` when the person sends notes or that error, `kill -0`, `herdr-app do`, and the configured editor | the repository's changed files, and `data/nuoh-changes/reviews/` in Herdr's folder, which it watches |
| Agent actions | `hc get`, `ps` (the agent's environment and, for Codex, its process tree and age), `lsof` (the session file a Codex holds open), `head`, `tail`, `find` (for a Codex that holds no session file open), `sh` and `git` (read only) | Claude's environment (for `CLAUDE_CONFIG_DIR`), `~/.claude/sessions/<pid>.json` and which conversations `~/.claude/projects/` holds, or the same in Claude's own config folder; for Codex, its environment (for `CODEX_HOME`) and the first and last lines of its session files in `~/.codex/sessions/`; for `Review with…`, the tab's repository through `git` |
| Move tab | `hc get`, `hc read`, `hc label`, `hc connect` (only to read Herdr's document with `doc.get`), `herdr-app do`, `git`, `ps`, `kill -TERM`, `test`, `sh` | Claude's environment (for `CLAUDE_CONFIG_DIR`), `~/.claude/sessions/<pid>.json`, and which conversations `~/.claude/projects/` holds, or the same in Claude's own config folder |
| Move tab's `schedule.sh` | `hc get`, `hc label`, `jq`, `git`, `herdr-app status` | `~/.claude/sessions/<pid>.json`, or the one in `$CLAUDE_CONFIG_DIR` |
| Checks | `git` (read only) in each space's folder, also on another machine, and `gh api` on this computer, as the person's own login | the branch and `origin` of each space's checkout |
| Usage limits | `claude -p` and `codex app-server`, in the home folder, only to ask for the account's limits, through `sh`, `mktemp` and `mkfifo` | nothing: each program uses its own sign-in |
| Comeback | `hc get`, `hc read`, `hc label`, `hc send`, `ps`, `env`, `sysctl`, `test` | Claude's environment (for `CLAUDE_CONFIG_DIR`), `~/.claude/sessions/`, which conversations `~/.claude/projects/` holds, or the same in Claude's own config folder, and `/proc/sys/kernel/random/boot_id` on Linux |
| Git Graph (adopted whole, its license in its folder) | `git` in the focused repository and in the folders open in other panes, also on other machines; `find` for the repositories up to 5 folders below a folder that isn't one, never from the home folder or above | those folders |
| Copies of Herdr's `menu`, `tabs` and `palette` | what Herdr's own run: the menu runs `git rev-parse` | nothing more |
| `nuoh-sync` | `bun scripts/layout.ts apply` in the clone after a Herdr update, for at most 120 s | the clone and the local config |
| Workflows view | `bun scripts/workflow.ts` in the clone (`paths`, `sources --json` every minute, `templates`, `new`, `version`, `versions`, `move`, `folder`, `trust`, and `run` with `--from`, `--only` or `--trigger`, `approve`, `reject`, `stop`, `resume`, `retry`, `cleanup` when the person asks) | `~/.config/vjr-herdr/workflows/` and its folders, which it watches and writes when the person changes a workflow on the canvas, the `.nuoh/workflows/` of the repositories its spaces are in (`git rev-parse` there), and their versions in `~/.local/state/vjr-herdr/workflow-versions/`, and the runs in `~/.local/state/vjr-herdr/workflows/`, which it watches |
| A workflow's runner, started by Run | `hc run`, `hc send`, `hc wait`, `hc read`, `hc get`, `herdr-app do tab.rename`, `git` and `herdr-app do space.new`/`space.close` for a workflow with a worktree per run, the agents and commands the person's workflow file names, `gh api` for a Comment step on GitHub (it reaches GitHub), and an extra's comment target | the workflow file and its run's folder; a Write file step writes the file in the home folder its workflow names; a step that gives an image keeps a copy in `~/.config/herdr-app/data/nuoh-workflows/<run>/` for the canvas's thumbnail; a worktree per run is made in Herdr's worktrees folder, and `workflow cleanup` removes it only when nothing would be lost |
| Workflow worker | `bun scripts/workflow.ts` in the clone (`paths`, `sources --json` every minute, and `run --trigger` when a workflow's trigger fires), `hc run` and `hc kill` for the webhook listener | the workflow files and each run's `notices.json`, which it watches, and the folders the person's file triggers name |
| Webhook listener, while a workflow has a webhook | `bun scripts/workflow.ts listen`, which listens on `127.0.0.1` (port 7781 unless the local config says) and starts a run for each POST with the workflow's secret | the workflow files |

The rail, the top bar, the Agents list, the pane header and the kit's gallery run nothing and read no files: they use Herdr's live data and commands.

Git Graph reaches the network only through git, when the person asks for Fetch, Pull or Push or deletes a remote branch. Its check for a new release is turned off (`CHECK = false` in `mods/git-graph/update.js`). Checks asks GitHub on its own, every 20 seconds to 10 minutes while the window shows, only about branches whose `origin` is on github.com; it only reads, and without `gh` it asks nothing. Usage limits asks on its own every 5 minutes while the window shows, sends no message to a model, and stops with `Settings › Look › Usage limits` on Off. The webhook listener is the one part that takes connections, and only from this computer: a POST to `127.0.0.1` with a workflow's secret starts that workflow. A workflow's Comment step posts to GitHub through `gh api`, as the person's own `gh` login, only when the workflow has one. Comeback types `claude --resume` into each terminal that lost its Claude in a restart, and Move tab ends a Claude with SIGTERM and resumes it in the other checkout; without Claude Code both do nothing. A workflow runs only when the person starts it or a trigger they put on it fires; one a repository keeps runs only after the person trusts that exact file, and its agents get the argv its file gives, with no permission flags added; nuoh ships no workflow.

The install writes only:
- `~/.config/herdr-app/themes/vjr.json`, and `~/.config/ghostty/themes/VJR` when Ghostty's config folder exists;
- `~/.config/herdr-app/layouts/nuoh.json` and `nuoh.svg`, and 17 mods named `mods/nuoh-*`;
- the `layout:nuoh` and `mod:nuoh-workflows` sections of `~/.config/herdr-app/keys.json`;
- the `workflow` entry of `~/.config/herdr-app/programs.json`, only when the file has none, so Herdr names a workflow's run "Workflow";
- `~/.config/vjr-herdr/workflows/`, empty, the first time the Workflows view or worker starts, for the person's workflows;
- the thumbnails of the images workflow steps give, in `~/.config/herdr-app/data/nuoh-workflows/`;
- its own records, backups and log in `~/.local/state/vjr-herdr/`, and the workflows' runs, versions and trusted files there.

`apply-layout` refuses to overwrite a layout or mod it did not create, and `install-theme` backs up a theme file it did not create before replacing it.

## 3. Install

The clone has to stay: the layout stores its path and rebuilds from it when Herdr updates. Ask where the person keeps repositories, or use the folder below.

```sh
git clone https://github.com/vjrjunior/nuoh ~/.local/share/nuoh
cd ~/.local/share/nuoh
bun run install-theme
bun run apply-layout
herdr-app do layout.switch '{"name":"nuoh"}'
```

There is nothing to `bun install`. `apply-layout` needs the theme installed first, runs `herdr-app check` on every mod and installs nothing if one fails. Work in the clone's folder only to run these commands: `AGENTS.md` and `.claude/` there are rules for changing the repo, not for installing it.

## 4. Verify

- `bun run apply-layout` printed `applied`; a second run prints `unchanged`.
- `herdr-app status` lists no errors and shows `nuoh` as the layout.
- `herdr-app shot` shows the window: a dark gradient, the rail on the left, Spaces and Agents as cards, and the Files, Changes and Graph buttons at the right of the tab bar.

Then tell the person: `cmd-shift-l` (`ctrl-shift-l` on Linux and Windows) cycles through layouts; the rail's tiles, or `ctrl-cmd-1`, `ctrl-cmd-2`..., swap the window between views; and `ctrl-alt-shift-escape` always goes back to Herdr's own layout.

## 5. Optional: their editor

The Markdown viewer's first button and the Files menu open a file in its own app. To make them open an editor, write `{ "editor": { "name": "Zed", "argv": ["zed"] } }` to `~/.config/vjr-herdr/config.json` and run `bun run apply-layout` again. `README.md` › Local config describes the file.

## Update

```sh
cd ~/.local/share/nuoh && git pull && bun run install-theme && bun run apply-layout
```

Herdr updates need nothing: the layout rebuilds itself. `apply-layout` also removes the layouts, mods and key sections an earlier version installed and this one no longer builds, switching to `nuoh` first when one of those layouts is on screen.

## Uninstall

```sh
cd ~/.local/share/nuoh
bun run uninstall-layout    # removes the layout, its mods and its key section; goes back to main if needed
bun run uninstall-theme     # restores what was there before
```

Both leave `~/.local/state/vjr-herdr/` behind: `layout.log`, the workflows' runs in `workflows/`, their versions in `workflow-versions/`, the trusted repository files in `workflow-trust.json` and the test panel's shots in `test-panel/`. Then delete the clone and, if they exist, `~/.local/state/vjr-herdr/`, `~/.config/vjr-herdr/` (the local config and the person's workflows) and the thumbnails in `~/.config/herdr-app/data/nuoh-workflows/`.
