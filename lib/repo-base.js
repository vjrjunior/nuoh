const BASES = ["origin/main", "origin/master", "main", "master"];

export const REPO_STATE =
  'git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0; ' +
  'printf "branch %s\\n" "$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"; ' +
  'printf "head %s\\n" "$(git rev-parse HEAD 2>/dev/null)"; ' +
  'printf "changes %s\\n" "$(git status --porcelain 2>/dev/null | wc -l | tr -d " ")"; ' +
  `for c in $(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null) ${BASES.join(" ")}; do ` +
  'git rev-parse --verify --quiet "$c^{commit}" >/dev/null || continue; ' +
  'printf "base %s %s\\n" "$c" "$(git merge-base "$c" HEAD 2>/dev/null)"; done';

export function parseRepoState(stdout) {
  const state = { branch: null, head: null, changes: 0, bases: [] };
  let seen = false;
  for (const line of String(stdout ?? "").split("\n")) {
    const [key, ...rest] = line.trim().split(" ");
    if (key === "branch") state.branch = rest[0] || null;
    else if (key === "head") state.head = rest[0] || null;
    else if (key === "changes") state.changes = Number(rest[0]) || 0;
    else if (key === "base" && rest[0] && !state.bases.some((base) => base.name === rest[0])) state.bases.push({ name: rest[0], mergeBase: rest[1] || null });
    else continue;
    seen = true;
  }
  return seen ? state : null;
}

export function chooseBase(state) {
  const ahead = state.bases.find((base) => base.mergeBase && base.mergeBase !== state.head);
  const base = ahead ?? state.bases[0] ?? null;
  return { base: base?.name ?? null, commits: Boolean(ahead) };
}

export function branchName(state) {
  if (state.branch && state.branch !== "HEAD") return state.branch;
  return state.head ? state.head.slice(0, 7) : "HEAD";
}
