# Checks

Tells you when the checks of a pull request fail, for the branches open in Spaces. A toast names them, the worktree reads `failing` in the Spaces tree, and [Changes](../changes/RECIPE.md) shows each failed check with the end of its error and a button that sends it to the agent working there. It draws nothing itself: it asks GitHub and shares what it finds.

![Checks](preview.png)

## What you see

- **The toast:** `Checks failed on feat/x`, with up to three checks, the repository and the pull request's number. A click goes to the space and opens Changes.
- **The mark:** `failing` after the worktree's name, with the checks in its tooltip ([Spaces tree](../spaces-tree/RECIPE.md)).
- **The strip** in Changes, in the panel and in the Review tab ([Changes](../changes/RECIPE.md)).

## How it behaves

- **Which branches:** the checkout each space's folder is in, here or on another machine, when its `origin` is on github.com. `git` runs where the space is; `gh` always runs on this computer, with the person's own login.
- **Which pull request:** the open one whose branch and head repository are the checkout's, looked for in `origin` and then in the repository it was forked from. The branch name alone would find a stranger's fork.
- **What failed means:** `FAILURE`, `TIMED_OUT`, `STARTUP_FAILURE`, `ACTION_REQUIRED` or `ERROR`. A cancelled run isn't a failure: it is mostly one that a newer push replaced. A check run again counts by its latest run.
- **When it tells:** once per commit, when every check is over, or 5 minutes after the first failure while others still run. What it told survives a restart, so a failure from while Herdr was closed is told once, 30 s after the window opens.
- **One toast, not two:** a worktree with a second line in the tree (shared `spaces-tree.lines`) is followed by another mod, which has its own notices, so this one stays quiet there.
- **How often:** every 20 s while a check runs and for 3 minutes after a push, else every 2 minutes; every 10 minutes with fewer than 500 of GitHub's 5,000 points an hour left. Never while the window is hidden, and at once when it shows again. A push from this computer is noticed within 20 s by the remote branch's tip.
- **No network** keeps what was known. Without `gh`, or signed out of it, the strip says what to do and nothing else shows.

## Built from

- `mods/checks/`: `main.js` the invisible worker, `git.js` the checkouts, `github.js` the question to `gh`.
- `lib/checks.js`: the query, its answer, when to tell and how long to wait.
- `recipes/checks.ts` installs it as `nuoh-checks` and adds the `checks-worker` block.
- Shared state: `checks.state`, by machine and checkout: the pull request, its commit, its state and its failed checks, or a `problem`. What was told is in the mod's `localStorage`.
- It runs `git` (read only) on each space's machine and `gh api graphql`. It writes nothing to GitHub.

## Watch out

- `gh` ends with code 1 when one repository of the question is gone, with the others' answer still in its output, so the output is read before the code.
- GitHub's own total for a commit says failure when its runs were only cancelled, so the state is worked out from each check.
- Only the first hundred checks of a commit are read. When GitHub's total says failure and none of them failed, it reads `One of the other checks`.
- GitHub Enterprise and other hosts aren't asked.

## Done when

- A branch open in Spaces whose pull request has a failing check gives one toast, whose click opens Changes on it, and its worktree reads `failing`.
- Closing and opening the window doesn't repeat the toast; a new commit that fails does tell again.
- `gh auth logout` turns the strip into the line that says how to sign in.
