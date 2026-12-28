import { parseRemote } from "../../lib/checks.js";

export const READ_CHECKOUTS =
  'for d in "$@"; do ' +
  'top=$(git -C "$d" --no-optional-locks rev-parse --show-toplevel 2>/dev/null) || continue; ' +
  'branch=$(git -C "$top" symbolic-ref --quiet --short HEAD 2>/dev/null); ' +
  'printf "root %s\\nurl %s\\nbranch %s\\npushed %s\\n" "$top" "$(git -C "$top" remote get-url origin 2>/dev/null)" "$branch" "$(git -C "$top" rev-parse --verify --quiet "refs/remotes/origin/$branch" 2>/dev/null)"; done';

export function parseCheckouts(text, on = null) {
  const checkouts = new Map();
  let last = null;
  for (const line of String(text ?? "").split("\n")) {
    const cut = line.indexOf(" ");
    const name = cut < 0 ? line : line.slice(0, cut);
    const value = cut < 0 ? "" : line.slice(cut + 1).trim();
    if (name === "root") {
      last = { on, root: value, repo: null, branch: null, pushed: null };
      checkouts.set(value, last);
    } else if (last && name === "url") last.repo = parseRemote(value);
    else if (last && name === "branch") last.branch = value || null;
    else if (last && name === "pushed") last.pushed = value || null;
  }
  return [...checkouts.values()];
}

export const pushesOf = (checkouts) => JSON.stringify(checkouts.map(({ on, root, repo, branch, pushed }) => [on, root, repo, branch, pushed]).sort());
