export const STORE_KEY = "changes.review";
export const TABS_KEY = "changes.tabs";
export const AGENT_KEY = "changes.agent";
export const MOST_BRANCHES = 50;
export const GROUPS = { staged: "Staged", work: "Changes", branch: "Changes since" };

export const storeKey = ({ on, root, branch }) => JSON.stringify([on ?? null, root, branch ?? null]);
export const fileKey = (file) => `${file.group}:${file.path}`;

const EMPTY = { viewed: {}, notes: [] };

export const reviewIn = (store, key) => ({ ...EMPTY, ...(store?.[key] ?? {}) });

export function withReview(store, key, change, now) {
  const next = { ...(store ?? {}) };
  const review = { ...reviewIn(store, key), ...change, at: now };
  if (!review.notes.length && !Object.keys(review.viewed).length) delete next[key];
  else next[key] = review;
  const kept = Object.entries(next).sort(([, a], [, b]) => (b.at ?? 0) - (a.at ?? 0)).slice(0, MOST_BRANCHES);
  return Object.fromEntries(kept);
}

const keysOf = (path) => ["staged", "work", "branch"].map((group) => `${group}:${path}`);

export const isMarked = (file, viewed) => keysOf(file.path).some((key) => key in viewed);

export const isViewed = (file, viewed) => Boolean(file.signature) && keysOf(file.path).some((key) => viewed[key] === file.signature);

export function toggleViewed(viewed, file) {
  if (!file.signature) return viewed;
  if (!isViewed(file, viewed)) return { ...viewed, [fileKey(file)]: file.signature };
  const keys = keysOf(file.path);
  return Object.fromEntries(Object.entries(viewed).filter(([key, mark]) => mark !== file.signature || !keys.includes(key)));
}

export function commitLabel(files, busy) {
  if (busy) return "Committing…";
  return files.some((file) => file.group === "staged") ? "Commit staged" : "Commit all";
}

export const nextWait = (took, least) => Math.min(60000, Math.max(least, took * 5));

export function groupsOf(files, baseName) {
  return Object.entries(GROUPS)
    .map(([id, label]) => ({ id, label: id === "branch" && baseName ? `${label} ${baseName}` : label, files: files.filter((file) => file.group === id) }))
    .filter((group) => group.files.length > 0);
}

export function totals(files) {
  return files.reduce((sum, file) => ({ add: sum.add + file.add, del: sum.del + file.del }), { add: 0, del: 0 });
}

export function stepFile(files, current, by, viewed = null) {
  if (!files.length) return null;
  const at = files.findIndex((file) => fileKey(file) === current);
  if (viewed) {
    const after = [...files.slice(at + 1), ...files.slice(0, Math.max(at, 0))];
    return after.find((file) => !isViewed(file, viewed)) ?? null;
  }
  if (at < 0) return files[0];
  return files[Math.min(files.length - 1, Math.max(0, at + by))];
}

export function sameFile(files, current) {
  if (!current) return null;
  const same = files.find((file) => fileKey(file) === current);
  if (same) return same;
  const path = current.slice(current.indexOf(":") + 1);
  return files.find((file) => file.path === path) ?? null;
}
