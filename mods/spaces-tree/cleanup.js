import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, notify, panes, shared, spaces, terminals } from "herdr";
import { PLACES_KEY, parseWorktrees, placeOf, readPlaces } from "../../lib/checkouts.js";
import { parseRefs, REFS_FORMAT } from "./tree.js";
import { CLEANUP_POPUP, cleanupPlan, IGNORED, linkCandidates, lockedIn, nulList, readLinks, removeMerged, stashedBranches } from "./merged.js";
import { git, symlinksIn } from "./git.js";
import { TEXT, confirmButton } from "../../kit/kit.js";

const given = () => props() ?? {};
const rowsOf = (p) => (Array.isArray(p.rows) ? p.rows.filter((row) => row && typeof row.path === "string" && typeof row.branch === "string") : []);
const plural = (count) => `${count} worktree${count === 1 ? "" : "s"}`;

async function lookAt(p) {
  const rows = rowsOf(p);
  try {
    const [list, refs] = await Promise.all([git(["worktree", "list", "--porcelain"], p.common), git(["for-each-ref", `--format=${REFS_FORMAT}`, "refs/heads"], p.common)]);
    const checkouts = list.code === 0 ? parseWorktrees(list.stdout) : null;
    const main = checkouts?.find((checkout) => checkout.main)?.path;
    const stash = main ? await git(["stash", "list", "--format=%gs"], main) : null;
    const status = {};
    const ignored = {};
    const links = {};
    await Promise.all(
      rows.map(async (row) => {
        [status[row.path], ignored[row.path]] = await Promise.all([git(["status", "--porcelain"], row.path).catch(() => null), git(IGNORED, row.path).catch(() => null)]);
        const asks = ignored[row.path]?.code === 0 ? linkCandidates(nulList(ignored[row.path].stdout)) : [];
        if (asks.length) links[row.path] = readLinks((await symlinksIn(asks, row.path).catch(() => null))?.stdout);
      }),
    );
    const kept = readPlaces(shared(PLACES_KEY));
    const local = (spaces() ?? []).filter((space) => space.machine == null);
    return cleanupPlan(rows, {
      checkouts,
      locked: lockedIn(list.stdout),
      heads: refs.code === 0 ? parseRefs(refs.stdout).heads : null,
      stashed: stash?.code === 0 ? stashedBranches(stash.stdout) : null,
      status,
      ignored,
      links,
      places: local.map((space) => placeOf(space, panes(), kept)),
      terminals: (terminals() ?? []).filter((one) => one.state === "live" && !String(one.address ?? "").includes("/")).map((one) => one.cwd),
    });
  } catch {
    return rows.map((row) => ({ ...row, reason: "Can't read git" }));
  }
}

export function startCleanup(view, cx) {
  view.plan = null;
  view.armed = null;
  view.busy = false;
  view.note = null;
  view.removed = new Set();
  cx.spawn(async (cx) => {
    view.plan = await lookAt(given());
    cx.notify();
  });
}

function finish(view, removed, cx) {
  const names = removed.map((row) => row.branch).join(", ");
  notify({ title: `Removed ${plural(removed.length)}`, body: names, level: "success" });
  closeOverlay(view.overlay ?? given().overlay);
  cx.notify();
}

function confirm(view, cx) {
  view.armed = null;
  view.busy = true;
  view.note = null;
  cx.notify();
  cx.spawn(async (cx) => {
    const p = given();
    view.plan = await lookAt(p);
    const going = view.plan.filter((row) => !row.reason);
    if (!going.length) {
      view.busy = false;
      view.note = { text: "Nothing can go now", tone: "unknown" };
      cx.notify();
      return;
    }
    const { removed, failed } = await removeMerged(going, (args) => git(args, p.common));
    for (const row of removed) view.removed.add(row.path);
    view.busy = false;
    if (!failed) return finish(view, removed, cx);
    view.note = { text: `Stopped at ${failed.branch}: ${failed.message}`, tone: "blocked" };
    cx.notify();
  });
}

function rowView(row, view, t) {
  const removed = view.removed.has(row.path);
  const note = removed ? "Removed" : !view.plan ? "Checking…" : (row.reason ?? "Will be removed");
  const color = removed ? t.done : row.reason ? t.unknown : t.muted;
  return v_flex()
    .id(`cleanup-row-${row.path}`)
    .h(CLEANUP_POPUP.row)
    .flex_none()
    .justify_center()
    .gap(2)
    .child(div().min_w(0).truncate().text_size(TEXT.lg).line_height("18px").text_color(row.reason && !removed ? t.muted : t.foreground).child(row.branch))
    .child(div().min_w(0).truncate().text_size(TEXT.sm).line_height("16px").text_color(color).child(note));
}

export function cleanupView(view, t) {
  const p = given();
  const rows = view.plan ?? rowsOf(p);
  const count = (view.plan ?? []).filter((row) => !row.reason && !view.removed.has(row.path)).length;
  const { pad, head, gap, row, rows: shown, foot } = CLEANUP_POPUP;
  return v_flex()
    .id("cleanup-popup")
    .size_full()
    .p(pad)
    .gap(gap)
    .bg(t.popover)
    .text_color(t.foreground)
    .child(
      v_flex()
        .h(head)
        .flex_none()
        .gap(2)
        .child(div().text_size(TEXT.title).line_height("18px").font_semibold().child("Clean up merged"))
        .child(div().min_w(0).truncate().text_size(TEXT.sm).line_height("16px").text_color(t.unknown).child(`${p.name ?? ""} · merged into ${p.base ?? "the default branch"}`)),
    )
    .child(
      v_flex()
        .id("cleanup-rows")
        .h(Math.max(1, Math.min(rows.length, shown)) * row)
        .flex_none()
        .overflow_y_scrollbar()
        .children(rows.map((one) => rowView(one, view, t))),
    )
    .child(
      h_flex()
        .h(foot)
        .flex_none()
        .gap(8)
        .items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(TEXT.sm).when(view.note != null, (el) => el.text_color(t[view.note.tone] ?? t.unknown).child(view.note.text)))
        .child(
          confirmButton(
            "cleanup-go",
            {
              label: "Clean up",
              armedLabel: `Remove ${plural(count)}`,
              icon: "trash-2",
              tone: "accent",
              size: "md",
              armed: view.armed,
              loading: !view.plan || view.busy,
              disabled: count === 0,
              onArm: (cx, token) => {
                view.armed = token;
                cx.notify();
              },
              onDisarm: (cx, token) => {
                if (view.armed !== token) return;
                view.armed = null;
                cx.notify();
              },
              onConfirm: (cx) => confirm(view, cx),
            },
            t,
          ),
        ),
    );
}
