import { nameOf } from "../../lib/paths.js";

const REMOTES = "refs/remotes/";
const ORIGIN_HEAD = "refs/remotes/origin/HEAD";
const USUAL = ["main", "master"];

export const MENU_ROW = 31;
export const IGNORED = ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "--no-empty-directory", "-z"];
export const LINK_CHECK = 200;
const NAMED = 3;
export const CLEANUP_POPUP = { width: 300, pad: 12, head: 36, gap: 10, row: 40, rows: 6, foot: 28 };

export function cleanupHeight(count) {
  const { pad, head, gap, row, rows, foot } = CLEANUP_POPUP;
  return pad * 2 + head + gap + Math.max(1, Math.min(count, rows)) * row + gap + foot;
}

export function baseOf({ heads = {}, remotes = {}, symrefs = {} } = {}) {
  const remote = (ref) => (remotes[ref] ? { ref, sha: remotes[ref], name: ref.slice(REMOTES.length) } : null);
  const pointers = Object.keys(symrefs)
    .filter((ref) => ref.endsWith("/HEAD"))
    .sort((a, b) => Number(b === ORIGIN_HEAD) - Number(a === ORIGIN_HEAD));
  for (const pointer of pointers) {
    const found = remote(symrefs[pointer]);
    if (found) return found;
  }
  for (const name of USUAL) {
    const found = remote(`${REMOTES}origin/${name}`);
    if (found) return found;
  }
  for (const name of USUAL) if (heads[name]?.sha) return { ref: `refs/heads/${name}`, sha: heads[name].sha, name };
  return null;
}

export function remotesKey({ remotes = {} } = {}) {
  return Object.keys(remotes)
    .sort()
    .map((ref) => `${ref}=${remotes[ref]}`)
    .join(" ");
}

const upstreamOf = (head) => (head.upstream && !head.gone ? head.upstream : "");

export function markKey(head, base, remotes = "") {
  return [head.sha, base?.sha ?? "", upstreamOf(head), remotes].join("|");
}

export const nulList = (text) => (text ?? "").split("\0").filter(Boolean);
const names = nulList;

export async function judge(head, base, hasRemotes, run) {
  if (!base || !head?.sha || head.sha === base.sha) return null;
  const own = await run(["diff", "--name-only", "-z", "--no-renames", `${base.sha}...${head.sha}`]);
  if (own.code !== 0) return null;
  const files = names(own.stdout);
  if (!files.length) {
    const line = await run(["rev-list", "--first-parent", base.sha, "--not", `${head.sha}^@`]);
    if (line.code !== 0) return null;
    return line.stdout.split("\n").includes(head.sha) ? null : "merged";
  }
  const apart = await run(["diff", "--name-only", "-z", "--no-renames", base.sha, head.sha]);
  if (apart.code !== 0) return null;
  const differ = new Set(names(apart.stdout));
  if (files.every((file) => !differ.has(file))) return "merged";
  if (!hasRemotes || upstreamOf(head)) return null;
  const out = await run(["rev-list", "--count", head.sha, "--not", "--remotes"]);
  return out.code === 0 && Number(out.stdout.trim()) > 0 ? "local" : null;
}

export function dueMarks(repo, known = {}) {
  const out = [];
  for (const checkout of repo?.checkouts ?? []) {
    const head = !checkout.main && checkout.branch ? repo.refs?.[checkout.branch] : null;
    if (!head?.sha) continue;
    const key = markKey(head, repo.base, repo.remotes);
    const was = known[checkout.branch];
    if (was?.key === key || (was?.mark === "merged" && was.sha === head.sha)) continue;
    out.push({ branch: checkout.branch, head, key });
  }
  return out;
}

export function markFor(repo, known, branch) {
  const sha = branch ? repo?.refs?.[branch]?.sha : null;
  const was = branch ? known?.[branch] : null;
  return sha && was?.sha === sha ? was.mark : null;
}

export function markLook(mark, base) {
  if (mark === "merged") return { label: "merged", tone: "done", tooltip: `Merged into ${base?.name ?? "the default branch"}` };
  if (mark === "local") return { label: "local", tone: "neutral", tooltip: "Not pushed anywhere: only on this computer" };
  return null;
}

export function lockedIn(text) {
  const out = new Set();
  for (const block of (text ?? "").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const path = lines.find((line) => line.startsWith("worktree "))?.slice(9);
    if (path && lines.some((line) => line === "locked" || line.startsWith("locked "))) out.add(path);
  }
  return out;
}

export function stashedBranches(text) {
  const out = new Set();
  for (const line of (text ?? "").split("\n")) {
    const branch = /^(?:WIP on|On) (.+?): /.exec(line)?.[1];
    if (branch) out.add(branch);
  }
  return out;
}

const regenerable = (entry) => entry.replace(/\/+$/, "").split("/").includes("node_modules") || nameOf(entry) === ".DS_Store";

export function linkCandidates(entries) {
  return entries.filter((entry) => !regenerable(entry) && !entry.endsWith("/")).slice(0, LINK_CHECK);
}

export function readLinks(text) {
  return new Set(nulList(text).map((entry) => entry.replace(/^\.\//, "")));
}

export function lostIgnored(entries, links = new Set()) {
  return entries.filter((entry) => !regenerable(entry) && !links.has(entry));
}

export function ignoredNote(lost) {
  const more = lost.length - NAMED;
  return `Ignored files: ${lost.slice(0, NAMED).join(", ")}${more > 0 ? ` +${more}` : ""}`;
}

const inside = (path, folder) => typeof folder === "string" && (folder === path || folder.startsWith(`${path.replace(/\/+$/, "")}/`));

function reasonFor(row, facts) {
  if (!facts.checkouts) return "Can't read the worktrees";
  const checkout = facts.checkouts.find((known) => known.path === row.path);
  if (!checkout) return "Gone already";
  if (checkout.main) return "Main checkout";
  if (facts.locked?.has(row.path)) return "Locked";
  if (checkout.branch !== row.branch) return "On another branch now";
  if (!facts.heads) return "Can't read its branch";
  if (facts.heads[row.branch]?.sha !== row.sha) return "New commits since";
  if ((facts.places ?? []).some((folder) => inside(row.path, folder))) return "Open in a space";
  if ((facts.terminals ?? []).some((folder) => inside(row.path, folder))) return "A terminal is in it";
  const status = facts.status?.[row.path];
  if (!status || status.code !== 0) return "Can't read its changes";
  if (status.stdout.trim()) return "Uncommitted changes";
  const ignored = facts.ignored?.[row.path];
  if (!ignored || ignored.code !== 0) return "Can't read its ignored files";
  const lost = lostIgnored(nulList(ignored.stdout), facts.links?.[row.path]);
  if (lost.length) return ignoredNote(lost);
  if (!facts.stashed) return "Can't read the stash";
  if (facts.stashed.has(row.branch)) return "Has a stash";
  return null;
}

export function cleanupPlan(rows, facts) {
  return rows.map((row) => ({ ...row, reason: reasonFor(row, facts) }));
}

const firstLine = (text) => String(text ?? "").trim().split("\n").find(Boolean) ?? "";

async function step(run, args) {
  try {
    const out = await run(args);
    return out.code === 0 ? null : firstLine(out.stderr) || `git ${args[0]} failed`;
  } catch (error) {
    return firstLine(error?.message) || `git ${args[0]} failed`;
  }
}

export async function removeMerged(rows, run) {
  const removed = [];
  for (const row of rows) {
    const tree = await step(run, ["worktree", "remove", row.path]);
    if (tree) return { removed, failed: { ...row, message: tree } };
    const branch = await step(run, ["branch", "-D", row.branch]);
    if (branch) return { removed: [...removed, row], failed: { ...row, message: `Removed its folder, kept the branch: ${branch}` } };
    removed.push(row);
  }
  return { removed, failed: null };
}
