# Usage limits

Shows how much of the Claude and Codex plans' limits is used, before one stops an agent: a line per program under the Agents list, or a tile on the rail, with every limit a click away and a notice at 75% and at 90%.

![Usage limits](preview.png)

## What you see

- **Under the Agents list,** the default: a 26px row per program with its icon, a 4px bar, the percent used and the time until it renews (`4d`). It is the program's most used limit. In the folded sidebar, the icon alone, with a dot when it is tight ([Agents list](../agent-list/RECIPE.md)).
- **On the rail:** a `gauge` tile above Settings, with a dot when a limit is tight; its tooltip reads `Claude 8% · Codex 0%` ([Rail](../rail/RECIPE.md)).
- **The popup,** 300px wide at the pointer, from a click on either: per program its icon, name and plan, then a row per limit (`5 hours`, `Week`, `Week · Fable`) with `renews in 4d 10h`, the percent and a bar. The mark on the bar is how much of the period has passed: a bar beyond it is being used faster than it lasts. At the foot, `Read 2m ago` and a button that reads again.
- **Colors:** the bar is `muted` under 75%, `working` from 75% and `blocked` from 90%.
- **The toast:** `Claude's weekly limit is at 78%`, `Renews in 2d 4h`. A click opens the popup.

## How it behaves

- **Settings › Look › Usage limits** picks the place: `Agents card`, `Rail` or `Off`. Off asks nothing and tells nothing.
- **Where the numbers come from:** the person's own `claude` and `codex`, each asked for its account's limits with its own sign-in. It reads no credentials and sends no message to a model.
- **How often:** when the window opens, every 5 minutes while it shows, 5 s after a limit renews and from the popup's button. Never while the window is hidden; on showing again, at once when the last reading is over 5 minutes old.
- **The number** is what was used, rounded, as in Claude Code's status line.
- **The toast** comes once per limit, level and period, and what it told survives a restart. Going from under 75% straight past 90% gives only the second.
- **A failed reading** keeps the last one, with the reason in the popup, and dims it once it is 15 minutes old. With nothing read yet, the row shows `–` and its tooltip the reason. After a limit's renewal time its old percent isn't shown.
- **A program that isn't installed, is signed out or runs on an API key** has no row; with neither, there is no footer and no tile.

## Built from

- `mods/usage/`: `main.js` the invisible worker and, with `role: "limits"`, the popup; `ask.js` the two `sh` scripts that ask.
- `lib/usage.js`: both answers read into one shape, the levels, the times, what to tell and when to ask next.
- `recipes/usage.ts` installs it as `nuoh-usage` and adds the `usage-worker` block; `recipes/options.ts` declares `usage_limits`.
- The kit's `usageRow` and `limitRow`.
- Shared state: `usage.state`, by program: its plan, limits, when it was read and a `problem`; and `reading` during a reading asked by hand. What was told is in the mod's `localStorage` (`usage.told`).
- It runs `claude -p` with the `get_usage` control request, and `codex app-server` with `account/rateLimits/read`.

## Watch out

- The question to Claude isn't one its documentation offers that we know of, and Codex marks `app-server` experimental. A release can change either: the row then dims and the popup says it couldn't be read.
- Both stay open while their input is open, so the script talks to them through named pipes, closes them on the answer and ends a program that hasn't answered in 20 s.
- Claude's `percent` is rounded up; `percent_precise` is the one its status line rounds.
- Claude reports the 5-hour limit only while one runs, so its row comes and goes.
- The levels are Claude's own; Codex reports none and gets the same.
- Only the default account of each program is asked. Limits of accounts on other machines aren't.

## Done when

- The Agents card ends in a row for each signed-in program, and Claude's week is the number its status line gives.
- `Rail` moves them to a tile above Settings, `Off` removes both, and `Agents card` brings the rows back.
- A click on either opens the popup, and its button turns `Read 2m ago` into `Read just now`.
- A limit past 75% gives one toast, not repeated by closing and opening the window.
