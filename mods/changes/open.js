import { exec, focused, notify, panes, run, setShared, shared, spaces } from "herdr";
import { locate, placeKey } from "../../lib/find-files.js";
import { TABS_KEY } from "./logic.js";

export const CHANGES = { name: "changes" };
export const REVIEW = "review";
const TITLE = "Review";

const isOpen = (entry) => Boolean(entry?.tab) && panes().some((pane) => pane.tab === entry.tab && pane.mod === CHANGES.name);

export function reviewTab(on, root) {
  const entry = shared(TABS_KEY)?.[placeKey(on, root)];
  return isOpen(entry) ? entry : null;
}

function keepTab(on, root, entry) {
  const open = Object.entries(shared(TABS_KEY) ?? {}).filter(([, other]) => isOpen(other));
  setShared(TABS_KEY, { ...Object.fromEntries(open), [placeKey(on, root)]: entry });
}

async function act(name, args) {
  const result = await exec("herdr-app", ["do", name, JSON.stringify(args)]);
  let made = null;
  try {
    made = JSON.parse(result.stdout);
  } catch {}
  if (result.code !== 0 || !made) throw new Error(made?.error ?? (result.stderr.trim() || `${name} failed`));
  return made;
}

export async function openReview({ on = null, root }) {
  const from = focused()?.tab ?? null;
  const known = reviewTab(on, root);
  if (known) {
    if (from && from !== known.tab) keepTab(on, root, { ...known, from });
    const space = spaces().find((one) => one.tabs?.some((tab) => tab.id === known.tab));
    if (space && !space.active) run("space.select", { id: space.id });
    run("tab.select", { id: known.tab });
    return;
  }
  const space = spaces().find((one) => one.active && (one.machine ?? null) === on) ?? spaces().find((one) => (one.machine ?? null) === on);
  try {
    const made = await act("tab.new", { name: TITLE, mod: CHANGES.name, props: { role: REVIEW, root, on }, ...(space ? { space: space.id } : {}) });
    keepTab(on, root, { tab: made.tab, from });
    if (made.pane) run("pane.rename", { pane: made.pane, name: TITLE });
  } catch (error) {
    notify({ title: "Couldn't open the review", body: error.message, level: "error" });
  }
}

export async function reviewFocused() {
  const where = locate(focused(), panes(), spaces().find((space) => space.active));
  const on = where.machine ?? null;
  const result = where.cwd ? await exec("git", ["rev-parse", "--show-toplevel"], { cwd: where.cwd, on }).catch(() => null) : null;
  const root = result?.code === 0 ? result.stdout.trim() : "";
  if (root) return openReview({ on, root });
  notify({ title: "Nothing to review here", body: where.cwd ? "The focused pane isn't in a git repository" : "The focused pane has no folder", level: "warning" });
}
