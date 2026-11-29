import { div, PathBuilder } from "gpui-kit";
import { h_flex, Input, v_flex } from "gpui-base";
import {
  addNodeMenu,
  agentPicker,
  branchRow,
  button,
  canvasBar,
  nodeCheck,
  edgeBadge,
  edgeLook,
  emptyState,
  groupBox,
  heading,
  historyStrip,
  icon,
  iconButton,
  input,
  lockNotice,
  menuItem,
  minimap,
  noteTone,
  noteToolbar,
  nodeButton,
  nodeField,
  nodeResult,
  avatar,
  nodeHead,
  nodeSegment,
  nodeToggle,
  nodeShell,
  spacePicker,
  triggerLine,
  nodeToolbar,
  port,
  refMenu,
  refMenuHeight,
  REF_MENU,
  refusal,
  selectionToolbar,
  stickyNote,
  TEXT,
  taskRow,
  templateChip,
  textareaField,
  toneColor,
  zoomBar,
} from "../../kit/kit.js";
import { DAYS, nextSlot, slotLabel } from "../../lib/schedule.js";
import { LETTER } from "../../lib/space-colors.js";
import { givesOf, graphOf, isEntry, isOutput, isTrigger, LEVELS, loopKey, nodeKind, takesOf } from "../../lib/workflow.js";
import { bounds, COMET_MS, cometAt, edgeRoutes, GROUP, gridLines, groupBoxes, inPort, minimapOf, NODE_W, noteBoxes, outPort, rectOf, samples, TEXT_LINE, toScreen } from "./canvas.js";
import { ADD_KINDS, ALIGN } from "./editor.js";
import { agentLabel, ago, CHIP_FIELDS, edgeState, historyCount, historyDots, nodeMeta, pickedResult, REF_GROUPS, shownRefs, resultOf, RUN_LOOK, runLine, startedBy } from "./logic.js";

const MONO = "JetBrains Mono";
const TOOLBAR_W = 104;
const SELECTION_W = 196;
const ALIGN_W = 220;
const MENU_W = 260;
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const EVERY_AT = [
  { id: "every", label: "Every" },
  { id: "at", label: "At" },
];
const EVENT_KINDS = [
  { id: "done", label: "Finishes", width: 74 },
  { id: "blocked", label: "Needs you", width: 80 },
  { id: "idle", label: "Goes idle", width: 78 },
];
const GIVES_ITEMS = [
  { id: "text", label: "Text" },
  { id: "image", label: "Image" },
  { id: "file", label: "File" },
];

function givesRow(view, node, t, z) {
  const id = node.id;
  return holdField(view, id, h_flex().id(`workflows-gives-row-${id}`).w_full().gap(8 * z).items_center())
    .child(div().flex_none().text_size(TEXT.sm * z).font_medium().text_color(t.unknown).child("Gives"))
    .child(nodeSegment(`workflows-gives-${id}`, { items: GIVES_ITEMS, on: givesOf(node), onPick: (gives, cx) => view.edit(id, "gives", gives, cx) }, t, z));
}

const MODES = [
  { id: "replace", label: "Replace" },
  { id: "append", label: "Append" },
];

function card(el, t) {
  return el.rounded(10).bg(t.raised).border_1().border_color(t.foreground + "1F").shadow_lg();
}

function screenSegments(segments, camera) {
  return segments.map((seg) => ({
    line: seg.line,
    from: toScreen(seg.from, camera),
    to: toScreen(seg.to, camera),
    c1: seg.c1 ? toScreen(seg.c1, camera) : null,
    c2: seg.c2 ? toScreen(seg.c2, camera) : null,
  }));
}

function paintPaths(groups) {
  return Object.entries(groups)
    .filter(([, group]) => group.segments.length)
    .map(([key, group]) => {
      let builder = PathBuilder.stroke(group.look.width * group.z);
      if (group.look.dash) builder = builder.dash_array(group.look.dash.map((one) => one * group.z));
      for (const seg of group.segments) {
        builder = builder.move_to(seg.from.x, seg.from.y);
        builder = seg.line ? builder.line_to(seg.to.x, seg.to.y) : builder.cubic_bezier_to(seg.to.x, seg.to.y, seg.c1.x, seg.c1.y, seg.c2.x, seg.c2.y);
      }
      const painted = window.paint_path(builder.build(), group.look.color).absolute().left(0).top(0).size_full();
      return key === "running" ? painted.loop("opacity", { from: 0.45, to: 1, period: 1200 }) : painted;
    });
}

export function gridLayer(viewport, camera, t) {
  const grid = gridLines(viewport, camera);
  if (!grid.rows.length || !viewport.width) return null;
  let builder = PathBuilder.stroke(1.6).dash_array([1.6, grid.spacing - 1.6]);
  for (const y of grid.rows) builder = builder.move_to(grid.startX - 0.8, y).line_to(viewport.width, y);
  return window.paint_path(builder.build(), t.foreground + "1C").absolute().left(0).top(0).size_full();
}

function loopLabel(route, run) {
  const taken = run?.loops?.[loopKey(route.edge)] ?? 0;
  return run && taken ? `back ${taken} of ${route.edge.max ?? "?"}` : `up to ${route.edge.max ?? "?"}×`;
}

export function edgesLayer(view, scene, t) {
  const { workflow, camera, run, status, places, heights } = scene;
  const graph = graphOf(workflow);
  const routes = edgeRoutes(workflow, places, heights);
  const groups = {};
  const badges = [];
  let comets = 0;
  for (const route of routes) {
    const index = route.edge.index;
    const selected = view.sel.edge === index;
    const state = selected ? "selected" : view.hotEdges?.has(index) ? "delete" : edgeState(graph, run, route.edge, status);
    const look = edgeLook(state, t);
    if (state === "running") {
      const comet = cometAt(samples(route.segments, 16).map((point) => toScreen(point, camera)), scene.now, COMET_MS);
      if (comet) {
        comets += 1;
        const dot = (key, point, size, alpha) =>
          div()
            .id(`workflows-comet-${index}-${key}-${comet.lap}`)
            .absolute()
            .left(point.x - size / 2)
            .top(point.y - size / 2)
            .size(size)
            .rounded(size / 2)
            .bg(t.accent + alpha)
            .transition("left", { duration: COMET_MS, easing: "linear" })
            .transition("top", { duration: COMET_MS, easing: "linear" });
        badges.push(dot("tail-2", comet.trail[1], 4 * camera.z, "40"), dot("tail-1", comet.trail[0], 6 * camera.z, "80"), dot("head", comet.point, 8 * camera.z, ""));
      }
    }
    const key = state === "running" ? "running" : `${look.color}|${look.width}|${look.dash ? 1 : 0}`;
    (groups[key] ??= { look, z: camera.z, segments: [] }).segments.push(...screenSegments(route.segments, camera));
    if (!route.loop) continue;
    const at = toScreen(route.badge, camera);
    badges.push(
      h_flex()
        .id(`workflows-loop-${index}`)
        .absolute()
        .left(at.x - (selected ? 70 : 50) * camera.z)
        .top(at.y - 11 * camera.z)
        .items_center()
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          view.selectEdge(index, cx);
        })
        .child(
          edgeBadge(
            `workflows-loop-badge-${index}`,
            { label: loopLabel(route, run), selected, onLess: (cx) => view.loopMax(index, -1, cx), onMore: (cx) => view.loopMax(index, 1, cx) },
            t,
            camera.z,
          ),
        ),
    );
  }
  if (view.pull) {
    const from = toScreen(view.pull.start, camera);
    const to = view.pull.point;
    const bend = Math.max(48, Math.abs(to.x - from.x) / 2);
    groups.pull = { look: edgeLook(view.pull.refused ? "refused" : "pulling", t), z: camera.z, segments: [{ from, c1: { x: from.x + bend, y: from.y }, c2: { x: to.x - bend, y: to.y }, to }] };
  }
  return { paths: paintPaths(groups), badges, routes, comets };
}

function holdField(view, id, el) {
  return el.on_mouse_down("left", (_e, cx) => {
    cx.stop_propagation();
    view.pressField(id, cx);
  });
}

function chipsFor(view, id, field, t, z) {
  if (!CHIP_FIELDS.includes(field)) return null;
  return (token) => {
    const label = token.token.label ?? token.token.text;
    return templateChip(`workflows-chip-${id}-${field}-${token.range.start}`, { label, problem: view.chipProblem(id, label), selected: token.selected, height: token.line_height, font: MONO }, t, z);
  };
}

function fieldFor(view, id, field, t, z, options) {
  const state = view.preview || view.isLocked() ? null : view.field(id, field);
  const focused = view.typing === `${id}:${field}`;
  const chips = state ? chipsFor(view, id, field, t, z) : null;
  const line = state && options.line ? (chips ? Input.new(state).token(chips) : Input.new(state)) : null;
  const content = !state ? nodeField(options.text ?? "", t, { z, ...options }) : line ? nodeField(line, t, { z, focused, ...options }) : textareaField(state, t, { z, focused, ...options, token: chips });
  return holdField(view, id, div().id(`workflows-field-${id}-${field}`).w_full()).child(content);
}

function stepButton(view, id, scene, t, z) {
  return nodeButton(`workflows-step-${id}`, { label: "Run step", icon: "play", disabled: !scene.valid, loading: view.busy === `only:${id}`, onClick: (cx) => view.runNode(id, "only", cx) }, t, z);
}

function scheduleLine(view, node, scene, t, z) {
  const missed = view.missed(scene.name, node.id);
  const next = nextSlot(node.schedule, scene.now);
  if (missed) return triggerLine(`workflows-line-${node.id}`, { icon: "circle-alert", text: `Missed ${missed.missed} ${missed.missed === 1 ? "run" : "runs"} while Herdr was closed`, tone: "blocked" }, t, z);
  return triggerLine(`workflows-line-${node.id}`, { icon: "calendar-clock", text: next ? `Next run · ${slotLabel(next, scene.now)}` : "Fix the times to see the next run", tone: next ? null : "blocked" }, t, z);
}

function triggerBody(view, node, scene, t, z) {
  const id = node.id;
  const kind = nodeKind(node);
  const body = [];
  const row = (key) => holdField(view, id, h_flex().id(`workflows-${key}-${id}`).w_full().gap(6 * z).items_center());
  if (kind === "schedule") {
    const every = node.schedule?.every !== undefined;
    body.push(
      row("every-row").child(
        nodeSegment(`workflows-every-${id}`, { items: EVERY_AT, on: every ? "every" : "at", onPick: (mode, cx) => view.edit(id, "schedule", mode === "every" ? { every: "1h" } : { at: ["09:00"], days: DAYS.filter((day) => !["sat", "sun"].includes(day)) }, cx) }, t, z),
      ),
    );
    if (every) body.push(fieldFor(view, id, "schedule.every", t, z, { rows: 1, line: true, mono: MONO, text: node.schedule.every ?? "" }));
    else {
      body.push(fieldFor(view, id, "schedule.at", t, z, { rows: 1, line: true, mono: MONO, text: (node.schedule?.at ?? []).join(", ") }));
      const days = node.schedule?.days ?? DAYS;
      body.push(
        row("days").children(
          WEEK.map((index) => {
            const day = DAYS[index];
            const on = days.includes(day);
            const next = on ? days.filter((one) => one !== day) : DAYS.filter((one) => one === day || days.includes(one));
            return nodeToggle(`workflows-day-${id}-${day}`, { label: DAY_LETTERS[index], on, width: 28, onClick: (cx) => next.length && view.edit(id, "schedule.days", next.length === 7 ? null : next, cx) }, t, z);
          }),
        ),
      );
    }
    body.push(scheduleLine(view, node, scene, t, z));
  } else if (kind === "webhook") {
    const url = view.hookUrl(scene.name, node);
    body.push(nodeHead("URL", t, z));
    body.push(
      holdField(view, id, div().id(`workflows-url-${id}`).w_full()).child(
        nodeField(
          h_flex()
            .w_full()
            .gap(6 * z)
            .items_center()
            .child(div().flex_1().min_w(0).truncate().child(url ?? "Waiting for the port"))
            .child(iconButton(`workflows-copy-${id}`, { icon: "copy", tooltip: "Copy", size: "xs", onClick: (cx) => url && view.copy(url, cx) }, t)),
          t,
          { z, rows: 1, mono: MONO },
        ),
      ),
    );
    body.push(row("secret-row").child(nodeButton(`workflows-secret-${id}`, { label: "New secret", icon: "refresh-cw", fill: false, onClick: (cx) => view.newSecret(id, cx) }, t, z)).child(div().text_size(TEXT.md * z).text_color(t.dim).child("A JSON body fills inputs")));
    const listener = view.listener;
    body.push(triggerLine(`workflows-line-${id}`, listener?.error ? { icon: "circle-alert", text: listener.error, tone: "blocked" } : { icon: "radio", text: listener?.port ? `Listening on this computer only, port ${listener.port}` : "Listening on this computer only" }, t, z));
  } else if (kind === "event") {
    const on = node.event?.on ?? [];
    body.push(nodeHead("WHEN AN AGENT", t, z));
    body.push(
      row("events").children(
        EVENT_KINDS.map((one) =>
          nodeToggle(`workflows-on-${id}-${one.id}`, { label: one.label, on: on.includes(one.id), width: one.width, onClick: (cx) => view.edit(id, "event.on", on.includes(one.id) ? on.filter((kind) => kind !== one.id) : [...on, one.id], cx) }, t, z),
        ),
      ),
    );
    const program = view.agentNamed(node.event?.program);
    body.push(
      row("filter")
        .child(agentPicker(`workflows-program-${id}`, { program: program?.program ?? null, name: program?.name ?? "Any agent", open: view.menu?.kind === "program" && view.menu.node === id, onClick: (cx) => view.openMenu({ kind: "program", node: id }, cx) }, t, z))
        .child(div().flex_1().min_w(0).child(fieldFor(view, id, "event.title", t, z, { rows: 1, line: true, text: node.event?.title ?? "" }))),
    );
    body.push(fieldFor(view, id, "event.folder", t, z, { rows: 1, line: true, mono: MONO, text: node.event?.folder ?? "" }));
  } else if (kind === "file") {
    body.push(nodeHead("A NEW FILE IN", t, z));
    body.push(
      row("folder")
        .child(div().flex_1().min_w(0).child(fieldFor(view, id, "file.folder", t, z, { rows: 1, line: true, mono: MONO, text: node.file?.folder ?? "" })))
        .child(nodeButton(`workflows-choose-${id}`, { label: "Choose…", fill: false, onClick: (cx) => view.chooseFolder(id, cx) }, t, z)),
    );
    body.push(fieldFor(view, id, "file.match", t, z, { rows: 1, line: true, mono: MONO, text: node.file?.match ?? "" }));
    body.push(triggerLine(`workflows-line-${id}`, { icon: "eye", text: "Waiting for a new file" }, t, z));
  }
  const space = view.spaceAt(node.folder);
  body.push(
    holdField(view, id, div().id(`workflows-space-row-${id}`).w_full()).child(
      spacePicker(
        `workflows-space-${id}`,
        { name: space?.name ?? node.folder ?? null, face: space ? avatar(space.name, { fill: view.spaceFill(space, t), letter: LETTER }, { size: 14 * z, radius: 4 * z, textSize: 8.5 * z }) : null, open: view.menu?.kind === "space" && view.menu.node === id, onClick: (cx) => view.openMenu({ kind: "space", node: id }, cx) },
        t,
        z,
      ),
    ),
  );
  for (const name of Object.keys(scene.workflow.inputs ?? {})) body.push(fieldFor(view, id, `input.${name}`, t, z, { rows: 1, line: true, text: node.inputs?.[name] ?? "" }));
  return body;
}

function nodeBody(view, node, scene, nodeView, t) {
  const z = scene.camera.z;
  const kind = nodeKind(node);
  const id = node.id;
  const body = [];
  let actions = null;
  const busy = ["running", "waiting"].includes(nodeView.state) && !nodeView.cut;
  if (kind === "start") {
    for (const [name, one] of Object.entries(scene.workflow.inputs ?? {})) {
      const label = `${one.label ?? name}${one.required ? " · required" : ""}`;
      body.push(nodeField(one.default ? `${label}: ${one.default}` : label, t, { z, rows: 1 }));
    }
    const worktree = Boolean(scene.workflow.worktree);
    body.push(holdField(view, id, div().id(`workflows-worktree-row-${id}`)).child(nodeCheck(`workflows-worktree-${id}`, { label: "Worktree per run", checked: worktree, onClick: (cx) => view.setWorktree(!worktree, cx) }, t, z)));
    if (worktree) body.push(fieldFor(view, id, "worktree", t, z, { rows: 1, line: true, mono: MONO, text: typeof scene.workflow.worktree === "string" ? scene.workflow.worktree : "" }));
    actions = nodeButton(`workflows-start-${id}`, { label: "Run workflow", icon: "play", variant: "primary", disabled: !scene.valid, onClick: () => view.openRun() }, t, z);
  } else if (kind === "agent" || kind === "continue") {
    body.push(fieldFor(view, id, "task", t, z, { rows: 3, text: node.task ?? "" }));
    const label = agentLabel(node, scene.workflow, view.agents);
    const modelState = kind === "agent" ? view.field(id, "model") : null;
    const model = kind === "agent" ? (modelState ? Input.new(modelState) : (label.model ?? "default")) : null;
    body.push(
      holdField(view, id, h_flex().id(`workflows-agent-row-${id}`).w_full().gap(6 * z).items_center())
        .child(agentPicker(`workflows-agent-${id}`, { program: label.program, name: label.name, model, open: view.menu?.kind === "agent" && view.menu.node === id, onClick: (cx) => view.openMenu({ kind: "agent", node: id }, cx) }, t, z))
        .child(div().flex_1())
        .when(node.answer != null, (el) => el.child(div().flex_none().text_size(TEXT.sm * z).text_color(t.dim).child(Object.keys(node.answer).join(" · ")))),
    );
    body.push(givesRow(view, node, t, z));
    if (!busy) actions = stepButton(view, id, scene, t, z);
    else if (view.liveAgent(id, scene)) actions = nodeButton(`workflows-show-${id}`, { label: "Show agent", icon: "terminal", onClick: () => view.showAgent(id) }, t, z);
  } else if (kind === "run") {
    body.push(fieldFor(view, id, "run", t, z, { rows: 1, line: true, mono: MONO, text: (node.run ?? []).join(" ") }));
    body.push(nodeCheck(`workflows-allow-${id}`, { label: "Goes on when it fails", checked: Boolean(node.allowFail), onClick: (cx) => view.edit(id, "allowFail", !node.allowFail, cx) }, t, z));
    body.push(givesRow(view, node, t, z));
    if (!busy) actions = stepButton(view, id, scene, t, z);
  } else if (kind === "condition") {
    body.push(fieldFor(view, id, "condition", t, z, { rows: 1, line: true, mono: MONO, text: node.condition ?? "" }));
    const branch = nodeView.record?.status === "done" ? nodeView.record.output : null;
    body.push(branchRow(`workflows-yes-${id}`, { label: branch === "yes" ? "Yes · taken" : "Yes", taken: branch ? branch === "yes" : null }, t, z));
    body.push(branchRow(`workflows-no-${id}`, { label: branch === "no" ? "No · taken" : "No", taken: branch ? branch === "no" : null }, t, z));
  } else if (isTrigger(node)) {
    body.push(...triggerBody(view, node, scene, t, z));
    actions = nodeButton(`workflows-now-${id}`, { label: "Run now", icon: "play", disabled: !scene.valid, loading: view.busy === `now:${id}`, onClick: (cx) => view.runNow(id, cx) }, t, z);
  } else if (kind === "notify") {
    body.push(fieldFor(view, id, "title", t, z, { rows: 1, line: true, text: node.title ?? "" }));
    body.push(fieldFor(view, id, "notify", t, z, { rows: 2, text: node.notify ?? "" }));
    const levels = LEVELS.map((level) => ({ id: level, label: level[0].toUpperCase() + level.slice(1) }));
    body.push(holdField(view, id, div().id(`workflows-level-row-${id}`)).child(nodeSegment(`workflows-level-${id}`, { items: levels, on: node.level ?? "info", onPick: (level, cx) => view.edit(id, "level", level, cx) }, t, z)));
    if (!busy) actions = stepButton(view, id, scene, t, z);
  } else if (kind === "write") {
    body.push(fieldFor(view, id, "write", t, z, { rows: 1, line: true, mono: MONO, text: node.write ?? "" }));
    body.push(fieldFor(view, id, "text", t, z, { rows: 2, text: node.text ?? "" }));
    body.push(holdField(view, id, div().id(`workflows-mode-row-${id}`)).child(nodeSegment(`workflows-mode-${id}`, { items: MODES, on: node.mode ?? "replace", onPick: (mode, cx) => view.edit(id, "mode", mode, cx) }, t, z)));
    if (!busy) actions = stepButton(view, id, scene, t, z);
  } else if (kind === "comment") {
    const target = view.target(node.comment);
    body.push(
      holdField(view, id, h_flex().id(`workflows-target-row-${id}`).w_full().gap(6 * z).items_center())
        .child(agentPicker(`workflows-target-${id}`, { icon: target.icon, name: target.label, open: view.menu?.kind === "target" && view.menu.node === id, onClick: (cx) => view.openMenu({ kind: "target", node: id }, cx) }, t, z))
        .child(div().flex_none().text_size(12 * z).text_color(t.unknown).child("on"))
        .child(div().flex_1().min_w(0).child(fieldFor(view, id, "on", t, z, { rows: 1, line: true, mono: MONO, text: node.on ?? "" }))),
    );
    body.push(fieldFor(view, id, "text", t, z, { rows: 2, text: node.text ?? "" }));
    if (!busy) actions = stepButton(view, id, scene, t, z);
  } else if (kind === "approve") {
    body.push(fieldFor(view, id, "approve", t, z, { rows: 1, line: true, text: node.approve ?? "" }));
    if (node.show != null) body.push(fieldFor(view, id, "show", t, z, { rows: 1, line: true, text: node.show }));
    if (nodeView.state === "waiting" && !nodeView.cut)
      actions = [
        nodeButton(`workflows-approve-${id}`, { label: "Approve", icon: "check", variant: "primary", loading: view.busy === `approve:${id}`, onClick: (cx) => view.decide("approve", id, cx) }, t, z),
        nodeButton(`workflows-reject-${id}`, { label: "Reject", icon: "x", variant: "danger", loading: view.busy === `reject:${id}`, onClick: (cx) => view.decide("reject", id, cx) }, t, z),
      ];
  }
  return { body, actions };
}

export function nodeLayer(view, scene, t) {
  const z = scene.camera.z;
  return (scene.workflow.nodes ?? []).map((node) => {
    const id = node.id;
    const place = view.dragging(id) ?? scene.places[id];
    const at = toScreen(place, scene.camera);
    const nodeView = scene.views[id];
    const missed = isTrigger(node) && nodeView.state === "idle" ? view.missed(scene.name, id) : null;
    const state = view.sel.nodes.includes(id) && ["idle", "done", "skipped"].includes(nodeView.state) ? "selected" : missed ? "missed" : nodeView.state;
    const { body, actions } = nodeBody(view, node, scene, nodeView, t);
    const strip = scene.history?.node === id ? scene.history : null;
    const picked = strip?.picked ?? null;
    const result = picked ? pickedResult(node, picked, scene.now) : resultOf(node, nodeView);
    const resultHead = result ? (result.head ?? (result.fields ? "ANSWER" : "RESULT")) : null;
    const resultEl = result
      ? nodeResult(
          {
            head: resultHead,
            text: result.text,
            color: result.tone ? t[result.tone] : null,
            fields: result.fields ?? null,
            back: picked ? { id: `workflows-history-back-${id}`, label: "Back to latest", onClick: (cx) => view.backToLatest(cx) } : null,
            image: result.image ? { path: result.image, name: result.name, openId: `workflows-open-${id}`, onOpen: () => view.openResult(result.path) } : null,
            file: result.file ? { name: result.name, icon: result.icon, openId: `workflows-open-${id}`, onOpen: () => view.openResult(result.file) } : null,
            font: MONO,
          },
          t,
          z,
        )
      : null;
    const stripEl = strip
      ? historyStrip(`workflows-history-${id}`, { dots: historyDots(strip, scene.run?.id ?? null, scene.now).map((dot) => ({ ...dot, onClick: (cx) => view.pickHistory(id, dot.run, cx) })), count: historyCount(strip), font: MONO }, t, z)
      : null;
    const resultBlock = resultEl && stripEl ? v_flex().w_full().gap(8 * z).child(resultEl).child(stripEl) : (resultEl ?? stripEl);
    const pickedRun = picked ? scene.runs.find((run) => run.id === picked.run) : null;
    const shownActions = picked
      ? [nodeButton(`workflows-history-use-${id}`, { label: "Use these settings", icon: "history", disabled: !view.historySettings(id), onClick: (cx) => view.useSettings(id, cx) }, t, z), ...[].concat(actions ?? [])]
      : actions;
    const name = view.renaming === id ? div().w(160 * z).child(input(view.renameState, t, { height: 18 * z })) : id;
    return div()
      .id(`workflows-place-${id}`)
      .absolute()
      .left(at.x)
      .top(at.y)
      .on_hover((on, cx) => view.hoverNode(id, on, cx))
      .on_mouse_down("left", (event, cx) => {
        cx.stop_propagation();
        view.pressNode(id, event, cx);
      })
      .on_mouse_down("right", (event, cx) => {
        cx.stop_propagation();
        view.openMenu({ kind: "context", node: id, at: view.local(event) }, cx);
      })
      .child(
        nodeShell(
          `workflows-node-${id}`,
          {
            kind: nodeKind(node),
            name,
            meta: missed ? `Missed ${missed.missed}` : pickedRun ? nodeMeta(pickedRun, id, picked.view, scene.now) : nodeMeta(scene.run, id, nodeView, scene.now),
            state,
            body,
            result: resultBlock,
            actions: shownActions,
          },
          t,
          z,
        ),
      );
  });
}

function portAt(key, point, state, handlers, z, t, shape = "text") {
  const half = 11 * Math.max(1, Math.min(z, 2));
  return div()
    .id(`workflows-port-${key}`)
    .absolute()
    .left(point.x - half)
    .top(point.y - half)
    .child(port(`workflows-port-dot-${key}`, { state, shape, ...handlers }, t, z));
}

function inShape(graph, id) {
  const sources = [...(graph.forwardIn.get(id) ?? []), ...(graph.loopIn.get(id) ?? [])].map((edge) => givesOf(graph.byId.get(edge.from)));
  return sources.find((gives) => gives !== "text") ?? "text";
}

export function groupLayer(view, scene, t) {
  const z = scene.camera.z;
  const places = view.drag?.moved ? { ...scene.places, ...Object.fromEntries(Object.keys(view.drag.from).map((id) => [id, view.dragging(id)])) } : scene.places;
  return groupBoxes(scene.workflow.groups, places, scene.heights, noteBoxes(scene.workflow.notes, (id) => view.noteOffset(id))).map((box) => {
    const at = toScreen(box, scene.camera);
    const selected = box.nodes.every((id) => view.selected().includes(id));
    const title = view.renamingGroup === box.id ? div().w(160 * z).child(input(view.groupState, t, { height: 18 * z })) : box.title;
    return div()
      .id(`workflows-group-${box.id}`)
      .absolute()
      .left(at.x)
      .top(at.y)
      .child(groupBox(`workflows-group-box-${box.id}`, { title, w: box.w * z, h: box.h * z, selected, onTitleDown: (event, cx) => view.pressGroup(box.id, event, cx) }, t, z));
  });
}

function noteHolder(view, id, at, el) {
  return div()
    .id(`workflows-note-${id}`)
    .absolute()
    .left(at.x)
    .top(at.y)
    .on_mouse_down("left", (event, cx) => {
      cx.stop_propagation();
      view.pressNote(id, event, cx);
    })
    .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
    .child(el);
}

function inkPath(points, color, z, camera) {
  let builder = PathBuilder.stroke(2 * z);
  points.forEach(([x, y], index) => {
    const at = toScreen({ x, y }, camera);
    builder = index ? builder.line_to(at.x, at.y) : builder.move_to(at.x, at.y);
  });
  return window.paint_path(builder.build(), color).absolute().left(0).top(0).size_full();
}

export function shapeLayer(view, scene, t) {
  const z = scene.camera.z;
  const boxes = noteBoxes(scene.workflow.notes, (id) => view.noteOffset(id));
  const out = [];
  for (const note of scene.workflow.notes ?? []) {
    if (note.kind !== "rect" && note.kind !== "ink") continue;
    const box = boxes[note.id];
    const look = noteTone(note.tone, t);
    const selected = view.sel.notes.includes(note.id);
    const at = toScreen(box, scene.camera);
    if (note.kind === "rect") {
      out.push(noteHolder(view, note.id, at, div().id(`workflows-rect-${note.id}`).w(box.w * z).h(box.h * z).rounded(8 * z).border_color(selected ? t.accent : look.color + "99").when(selected, (el) => el.border_2()).when(!selected, (el) => el.border_1())));
      continue;
    }
    const delta = view.noteOffset(note.id) ?? { x: 0, y: 0 };
    out.push(inkPath(note.points.map(([x, y]) => [x + delta.x, y + delta.y]), selected ? t.accent : look.color, z, scene.camera));
    out.push(noteHolder(view, note.id, at, div().id(`workflows-ink-${note.id}`).w(Math.max(box.w * z, 8)).h(Math.max(box.h * z, 8))));
  }
  if (view.shape) {
    const rect = rectOf(view.shape.from, view.shape.to);
    const at = toScreen(rect, scene.camera);
    out.push(div().id("workflows-drawing-rect").absolute().left(at.x).top(at.y).w(rect.w * z).h(rect.h * z).rounded(8 * z).border_1().border_color(t.accent));
  }
  if (view.ink?.points.length > 1) out.push(inkPath(view.ink.points, t.accent, z, scene.camera));
  return out;
}

export function noteLayer(view, scene, t) {
  const z = scene.camera.z;
  const boxes = noteBoxes(scene.workflow.notes, (id) => view.noteOffset(id));
  return (scene.workflow.notes ?? [])
    .filter((note) => note.kind === "note" || note.kind === "text")
    .map((note) => {
      const box = boxes[note.id];
      const at = toScreen(box, scene.camera);
      const selected = view.sel.notes.includes(note.id);
      const editing = view.editingNote === note.id;
      if (note.kind === "note") {
        const editor = editing ? textareaField(view.noteState, t, { z, focused: true }) : null;
        return noteHolder(view, note.id, at, stickyNote(`workflows-sticky-${note.id}`, { text: note.text ?? "", tone: note.tone ?? "accent", w: box.w * z, h: box.h * z, selected, editor }, t, z));
      }
      const look = noteTone(note.tone ?? "muted", t);
      const body = editing
        ? div().w(Math.max(box.w, 200) * z).child(textareaField(view.noteState, t, { z, focused: true }))
        : v_flex()
            .id(`workflows-text-${note.id}`)
            .px(2 * z)
            .rounded(4 * z)
            .when(selected, (el) => el.border_1().border_color(t.accent))
            .children(String(note.text ?? "").split("\n").map((line) => div().h(TEXT_LINE * z).text_size(16 * z).font_semibold().text_color(note.tone ? look.color : t.foreground).child(line)));
      return noteHolder(view, note.id, at, body);
    });
}

export function overLayer(view, scene, t) {
  const out = [];
  if (view.marquee) {
    const rect = rectOf(view.marquee.from, view.marquee.to);
    out.push(div().id("workflows-marquee").absolute().left(rect.x).top(rect.y).w(rect.w).h(rect.h).rounded(2).bg(t.accent + "1F").border_1().border_color(t.accent));
  }
  for (const [index, line] of (view.guideLines ?? []).entries()) {
    const at = toScreen(line.axis === "x" ? { x: line.at, y: line.from } : { x: line.from, y: line.at }, scene.camera);
    const length = (line.to - line.from) * scene.camera.z;
    out.push(div().id(`workflows-guide-${index}`).absolute().left(at.x).top(at.y).w(line.axis === "x" ? 1 : length).h(line.axis === "x" ? length : 1).bg(t.accent));
  }
  return out;
}

export function portLayer(view, scene, t) {
  if (view.isLocked()) return [];
  const z = scene.camera.z;
  const graph = graphOf(scene.workflow);
  const out = [];
  for (const node of scene.workflow.nodes ?? []) {
    const id = node.id;
    const kind = nodeKind(node);
    const place = view.dragging(id) ?? scene.places[id];
    const near = view.hover === id || view.sel.node === id;
    if (!isEntry(node)) {
      const connected = (graph.forwardIn.get(id) ?? []).length + (graph.loopIn.get(id) ?? []).length > 0;
      let state = connected ? "connected" : near ? "idle" : "hidden";
      const pulled = view.pull ? graph.byId.get(view.pull.from) : null;
      if (view.pull) state = view.pull.target === id ? (view.pull.refused ? "refused" : "under") : view.pull.from === id || (pulled && !takesOf(node).includes(givesOf(pulled))) ? "dimmed" : "target";
      out.push(portAt(`${id}-in`, toScreen(inPort(node, place), scene.camera), state, {}, z, t, pulled && view.pull.target === id ? givesOf(pulled) : inShape(graph, id)));
    }
    for (const branch of kind === "condition" ? ["yes", "no"] : isOutput(node) ? [] : [null]) {
      const connected = (scene.workflow.edges ?? []).some((edge) => edge.from === id && (edge.branch ?? null) === branch);
      let state = connected ? "connected" : near ? "idle" : "hidden";
      if (view.pull?.from === id && view.pull.branch === branch) state = "target";
      const onMouseDown = (event, cx) => {
        cx.stop_propagation();
        view.startPull(id, branch, event, cx);
      };
      out.push(portAt(`${id}-out${branch ? `-${branch}` : ""}`, toScreen(outPort(node, place, branch), scene.camera), state, { onMouseDown }, z, t, givesOf(node)));
    }
  }
  return out;
}

function selectionBox(view, scene) {
  const notes = noteBoxes(scene.workflow.notes);
  const boxes = [...view.sel.nodes.filter((id) => scene.places[id]).map((id) => ({ ...scene.places[id], w: NODE_W, h: scene.heights[id] ?? 0 })), ...view.sel.notes.filter((id) => notes[id]).map((id) => notes[id])];
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

function noteToolbarLayer(view, scene, t) {
  if (view.drag?.moved || view.marquee || view.editingNote) return null;
  const id = view.sel.notes[0];
  const note = (scene.workflow.notes ?? []).find((one) => one.id === id);
  const box = selectionBox(view, scene);
  if (!note || !box) return null;
  const at = toScreen(box, scene.camera);
  return div()
    .id("workflows-note-bar")
    .absolute()
    .left(at.x + (box.w * scene.camera.z) / 2 - 110)
    .top(Math.max(8, at.y - 44))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(
      noteToolbar(
        "workflows-note-toolbar",
        {
          tone: note.tone ?? (note.kind === "text" ? "muted" : "accent"),
          hot: view.deleteHot,
          onTone: (tone, cx) => view.toneNotes(tone, cx),
          onDuplicate: (cx) => view.duplicate(cx),
          onDelete: (cx) => view.remove(cx),
          onDeleteHover: (on, cx) => view.hotDelete(on, cx),
        },
        t,
      ),
    );
}

function selectionLayer(view, scene, t) {
  if (view.drag?.moved || view.marquee) return null;
  const z = scene.camera.z;
  const box = selectionBox(view, scene);
  if (!box) return null;
  const groups = scene.workflow.groups ?? [];
  const grouped = view.selected().every((id) => groups.some((group) => group.nodes.includes(id)));
  const at = toScreen(box, scene.camera);
  const left = at.x + (box.w * z) / 2 - SELECTION_W / 2;
  const top = Math.max(8, at.y - 44 - (grouped ? (GROUP.pad + GROUP.title) * z : 0));
  return div()
    .id("workflows-selection")
    .absolute()
    .left(left)
    .top(top)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(
      selectionToolbar(
        "workflows-selection-toolbar",
        {
          count: view.selected().length,
          grouped,
          aligning: view.menu?.kind === "align",
          hot: view.deleteHot,
          onGroup: (cx) => view.toggleGroup(cx),
          onAlign: (cx) => (view.menu?.kind === "align" ? view.closeMenu(cx) : view.openMenu({ kind: "align", at: { x: left, y: top + 40 } }, cx)),
          onDuplicate: (cx) => view.duplicate(cx),
          onDelete: (cx) => view.remove(cx),
          onDeleteHover: (on, cx) => view.hotDelete(on, cx),
        },
        t,
      ),
    );
}

export function toolbarLayer(view, scene, t) {
  if (view.isLocked()) return null;
  if (view.selected().length > 1) return selectionLayer(view, scene, t);
  if (view.sel.notes.length === 1) return noteToolbarLayer(view, scene, t);
  const id = view.sel.node;
  const node = id ? (scene.workflow.nodes ?? []).find((one) => one.id === id) : null;
  if (!node || view.drag?.moved || view.renaming || nodeKind(node) === "start") return null;
  const at = toScreen(scene.places[id], scene.camera);
  const kind = nodeKind(node);
  return div()
    .id("workflows-toolbar")
    .absolute()
    .left(at.x + (NODE_W * scene.camera.z) / 2 - TOOLBAR_W / 2)
    .top(Math.max(8, at.y - 44))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(
      nodeToolbar(
        "workflows-node-toolbar",
        {
          answer: kind === "agent" || kind === "continue",
          hot: view.deleteHot,
          onAnswer: (cx) => view.openMenu({ kind: "answer", node: id }, cx),
          onDuplicate: (cx) => view.duplicate(cx),
          onDelete: (cx) => view.remove(cx),
          onDeleteHover: (on, cx) => view.hotDelete(on, cx),
        },
        t,
      ),
    );
}

function menuBox(id, at, viewport, width, height, child) {
  const x = Math.max(8, Math.min(at.x, viewport.width - width - 8));
  const y = Math.max(8, Math.min(at.y, viewport.height - height - 8));
  return div()
    .id(id)
    .absolute()
    .left(x)
    .top(y)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .child(child);
}

function listBox(t, width, items, empty) {
  return card(v_flex().w(width).p(4).gap(1), t).children(items.length ? items : [div().p(8).text_size(TEXT.base).text_color(t.unknown).child(empty)]);
}

function matches(node, query) {
  return [node.id, node.task, node.condition, node.approve, node.show, node.notify, node.title, node.write, node.text, node.on, ...(node.run ?? [])].filter(Boolean).join(" ").toLowerCase().includes(query);
}

const FIND_ICON = { start: "play", agent: "bot", continue: "bot", run: "terminal", condition: "git-fork", approve: "flag", notify: "bell", write: "file-pen", comment: "message-square", schedule: "clock", webhook: "webhook", event: "zap", file: "file-plus" };

export function menuLayer(view, scene, t) {
  const menu = view.menu;
  if (!menu) return null;
  const anchor = menu.at ?? view.nodeAnchor(menu.node, scene);
  if (menu.kind === "add") {
    const query = (view.addSearch.value() ?? "").trim().toLowerCase();
    const kinds = ADD_KINDS.filter((entry) => (!menu.link || entry.group !== "Triggers") && (!query || entry.label.toLowerCase().includes(query) || entry.kind.includes(query)));
    const groups = ["Triggers", "Steps", "Flow", "Outputs"]
      .map((label) => ({
        label,
        items: kinds.filter((entry) => entry.group === label).map((entry) => ({ id: entry.kind, icon: entry.icon, label: entry.label, note: entry.note, selected: entry === kinds[0], onClick: (cx) => view.add(entry.kind, cx) })),
      }))
      .filter((group) => group.items.length);
    return menuBox("workflows-add-menu", anchor, scene.viewport, MENU_W, 50 + kinds.length * 30 + groups.length * 20, addNodeMenu("workflows-add", { search: view.addSearch, groups }, t));
  }
  if (menu.kind === "ref") {
    const place = scene.places[menu.node];
    if (!place) return null;
    const refs = shownRefs(scene.workflow, menu.node, menu.query);
    const groups = REF_GROUPS.map((label) => ({ label, items: refs.filter((ref) => ref.group === label) })).filter((group) => group.items.length);
    const at = toScreen(place, scene.camera);
    const below = { x: at.x, y: at.y + (scene.heights[menu.node] ?? 0) * scene.camera.z + 6 };
    return menuBox("workflows-ref-menu", below, scene.viewport, REF_MENU.width, refMenuHeight(groups), refMenu("workflows-ref", { groups, index: menu.index, font: MONO, onPick: (ref, cx) => view.pickRef(ref, cx) }, t));
  }
  if (menu.kind === "align") {
    const items = ALIGN.map((entry) => menuItem(`workflows-align-${entry.id}`, { icon: entry.icon, label: entry.label, onClick: (cx) => view.align(entry.id, cx) }, t));
    return menuBox("workflows-align-menu", anchor, scene.viewport, ALIGN_W, 16 + ALIGN.length * 30, card(v_flex().w(ALIGN_W).p(6).gap(2), t).children(items));
  }
  if (menu.kind === "find") {
    const query = (view.findState.value() ?? "").trim().toLowerCase();
    const found = (scene.workflow.nodes ?? []).filter((node) => !query || matches(node, query)).slice(0, 8);
    const items = found.map((node) => menuItem(`workflows-found-${node.id}`, { icon: FIND_ICON[nodeKind(node)] ?? "bot", label: node.id, onClick: (cx) => view.find(node.id, cx) }, t));
    return menuBox(
      "workflows-find-menu",
      anchor,
      scene.viewport,
      MENU_W,
      300,
      card(v_flex().w(MENU_W).p(6).gap(4), t)
        .child(input(view.findState, t, { kind: "search", height: 30 }))
        .child(v_flex().gap(1).children(items.length ? items : [div().p(8).text_size(TEXT.base).text_color(t.unknown).child("No step matches")])),
    );
  }
  if (menu.kind === "agent") {
    const node = scene.workflow.nodes.find((one) => one.id === menu.node);
    if (!node) return null;
    const items =
      nodeKind(node) === "continue"
        ? scene.workflow.nodes
            .filter((one) => one.id !== node.id && ["agent", "continue"].includes(nodeKind(one)))
            .map((one) => menuItem(`workflows-pick-${one.id}`, { icon: "bot", label: `Same agent as ${one.id}`, check: node.continue === one.id, onClick: (cx) => view.edit(node.id, "continue", one.id, cx, true) }, t))
        : (view.agents ?? []).map((agent) => menuItem(`workflows-pick-${agent.name}`, { icon: "bot", label: agent.name, detail: agent.installed ? "" : "not installed", check: (node.agent?.[0] ?? "") === agent.run?.[0], onClick: (cx) => view.pickAgent(node.id, agent.run, cx) }, t));
    return menuBox("workflows-agent-menu", anchor, scene.viewport, MENU_W, 16 + Math.max(items.length, 1) * 30, listBox(t, MENU_W, items, "No agent found"));
  }
  if (menu.kind === "space") {
    const node = scene.workflow.nodes.find((one) => one.id === menu.node);
    if (!node) return null;
    const items = view.localSpaces().map((space) => menuItem(`workflows-space-pick-${space.id}`, { icon: "folder", label: space.name, detail: view.shortFolder(space.folder), check: view.shortFolder(space.folder) === node.folder, onClick: (cx) => view.edit(node.id, "folder", view.shortFolder(space.folder), cx, true) }, t));
    return menuBox("workflows-space-menu", anchor, scene.viewport, 260, 12 + Math.max(items.length, 1) * 30, listBox(t, 260, items, "No space on this computer"));
  }
  if (menu.kind === "program") {
    const node = scene.workflow.nodes.find((one) => one.id === menu.node);
    if (!node) return null;
    const items = [
      menuItem("workflows-program-any", { icon: "bot", label: "Any agent", check: !node.event?.program, onClick: (cx) => view.edit(node.id, "event.program", null, cx, true) }, t),
      ...(view.agents ?? []).map((agent) => {
        const program = (agent.run?.[0] ?? "").split("/").pop();
        return menuItem(`workflows-program-${program}`, { icon: "bot", label: agent.name, check: node.event?.program === program, onClick: (cx) => view.edit(node.id, "event.program", program, cx, true) }, t);
      }),
    ];
    return menuBox("workflows-program-menu", anchor, scene.viewport, MENU_W, 12 + items.length * 30, listBox(t, MENU_W, items, ""));
  }
  if (menu.kind === "target") {
    const node = scene.workflow.nodes.find((one) => one.id === menu.node);
    if (!node) return null;
    const items = view.targets().map((target) => menuItem(`workflows-target-pick-${target.name}`, { icon: target.icon, label: target.label, check: node.comment === target.name, onClick: (cx) => view.edit(node.id, "comment", target.name, cx, true) }, t));
    return menuBox("workflows-target-menu", anchor, scene.viewport, 220, 12 + items.length * 30, listBox(t, 220, items, ""));
  }
  if (menu.kind === "answer") {
    return menuBox(
      "workflows-answer-menu",
      anchor,
      scene.viewport,
      320,
      150,
      card(v_flex().w(320).p(10).gap(6), t)
        .child(heading("Answer fields", t))
        .child(div().text_size(TEXT.sm).text_color(t.unknown).child("name: type, … with text, number, boolean or a|b|c, and ? when optional. Empty for a plain answer."))
        .child(input(view.answerState, t, { height: 30, font: MONO }))
        .when(view.answerProblem != null, (el) => el.child(div().text_size(TEXT.sm).text_color(t.blocked).child(view.answerProblem)))
        .child(
          h_flex()
            .justify_end()
            .gap(6)
            .child(button("workflows-answer-cancel", { label: "Cancel", variant: "ghost", size: "sm", onClick: (cx) => view.closeMenu(cx) }, t))
            .child(button("workflows-answer-save", { label: "Save", variant: "primary", size: "sm", onClick: (cx) => view.saveAnswer(cx) }, t)),
        ),
    );
  }
  if (menu.kind === "context") {
    const node = scene.workflow.nodes.find((one) => one.id === menu.node);
    if (!node) return null;
    const items =
      nodeKind(node) === "start"
        ? [menuItem("workflows-ctx-run", { icon: "play", label: "Run workflow", onClick: () => view.openRun() }, t)]
        : isTrigger(node)
          ? [
              menuItem("workflows-ctx-now", { icon: "play", label: "Run now", onClick: (cx) => view.runNow(node.id, cx) }, t),
              menuItem("workflows-ctx-rename", { icon: "file-text", label: "Rename", onClick: (cx) => view.startRename(node.id, cx) }, t),
              menuItem("workflows-ctx-duplicate", { icon: "copy-plus", label: "Duplicate", detail: "⌘D", onClick: (cx) => view.duplicate(cx, node.id) }, t),
              menuItem("workflows-ctx-delete", { icon: "trash-2", label: "Delete", detail: "⌫", danger: true, onClick: (cx) => view.remove(cx, node.id) }, t),
            ]
          : [
            menuItem("workflows-ctx-step", { icon: "play", label: "Run step", onClick: (cx) => view.runNode(node.id, "only", cx) }, t),
            menuItem("workflows-ctx-from", { icon: "play", label: "Run from here", onClick: (cx) => view.runNode(node.id, "from", cx) }, t),
            menuItem("workflows-ctx-rename", { icon: "file-text", label: "Rename", onClick: (cx) => view.startRename(node.id, cx) }, t),
            menuItem("workflows-ctx-duplicate", { icon: "copy-plus", label: "Duplicate", detail: "⌘D", onClick: (cx) => view.duplicate(cx, node.id) }, t),
            menuItem("workflows-ctx-delete", { icon: "trash-2", label: "Delete", detail: "⌫", danger: true, onClick: (cx) => view.remove(cx, node.id) }, t),
          ];
    return menuBox("workflows-context-menu", anchor, scene.viewport, 220, 12 + items.length * 30, listBox(t, 220, items, ""));
  }
  return null;
}

function mapBlocks(view, scene, map, t) {
  return (scene.workflow.nodes ?? []).map((node) => {
    const place = scene.places[node.id];
    const state = scene.views[node.id].state;
    const color = view.sel.nodes.includes(node.id) ? t.accent : state === "done" ? t.done + "99" : state === "running" ? t.working : state === "waiting" || state === "failed" ? t.blocked : t.muted + "66";
    return { x: place.x * map.scale + map.offset.x, y: place.y * map.scale + map.offset.y, w: NODE_W * map.scale, h: (scene.heights[node.id] ?? 100) * map.scale, color };
  });
}

export function barsLayer(view, scene, t) {
  const items = [
    div()
      .id("workflows-zoom")
      .absolute()
      .left(16)
      .bottom(16)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(
        zoomBar(
          "workflows-zoom-bar",
          {
            percent: scene.camera.z * 100,
            minimap: view.showMap,
            locked: view.preview ? null : Boolean(scene.workflow.locked),
            onLock: (cx) => view.toggleLock(cx),
            onOut: (cx) => view.zoomBy(1 / 1.2, cx),
            onIn: (cx) => view.zoomBy(1.2, cx),
            onPercent: (cx) => view.fitView(cx),
            onFit: (cx) => view.fitView(cx),
            onTidy: (cx) => view.tidyUp(cx),
            onMinimap: (cx) => view.toggleMap(cx),
          },
          t,
        ),
      ),
    h_flex()
      .id("workflows-bar-row")
      .absolute()
      .left(0)
      .right(0)
      .bottom(16)
      .justify_center()
      .child(
        div()
          .id("workflows-bar-hold")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(
            canvasBar(
              "workflows-canvas-bar",
              {
                tool: view.tool,
                onSelect: (cx) => view.setTool("select", cx),
                onHand: (cx) => view.setTool("hand", cx),
                onTool: (tool, cx) => view.setTool(tool, cx),
                onSearch: (cx) => view.openMenu({ kind: "find", at: { x: scene.viewport.width / 2 - MENU_W / 2, y: scene.viewport.height - 370 } }, cx),
                onAdd: (cx) => view.openMenu({ kind: "add", fromBar: true, at: { x: scene.viewport.width / 2 - MENU_W / 2, y: scene.viewport.height - 320 } }, cx),
              },
              t,
            ),
          ),
      ),
  ];
  if (view.isLocked())
    items.push(
      h_flex()
        .id("workflows-locked-row")
        .absolute()
        .left(0)
        .right(0)
        .bottom(72)
        .justify_center()
        .child(div().id("workflows-locked-hold").on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(lockNotice("workflows-locked", { onUnlock: (cx) => view.toggleLock(cx) }, t))),
    );
  if (view.showMap && scene.box) {
    const map = minimapOf(scene.box, scene.viewport, scene.camera);
    items.push(div().id("workflows-map").absolute().left(16).bottom(58).child(minimap("workflows-minimap", { blocks: mapBlocks(view, scene, map, t), view: map.view, onClick: (event, cx) => view.mapClick(event, map, cx) }, t)));
  }
  if (view.refusal) items.push(div().id("workflows-refusal").absolute().left(view.refusal.at.x + 14).top(view.refusal.at.y + 10).child(refusal(view.refusal.text, t)));
  return items;
}

export function noticesLayer(view, scene, t) {
  const notes = [];
  if (scene.problems.length) notes.push({ id: "problems", color: t.blocked, text: scene.problems[0] + (scene.problems.length > 1 ? `  (+${scene.problems.length - 1} more)` : "") });
  for (const [index, warning] of scene.warnings.entries()) notes.push({ id: `warning-${index}`, color: t.working, text: warning });
  if (view.doc?.conflict) {
    notes.push({
      id: "conflict",
      color: t.working,
      text: "The file changed outside while you were editing.",
      actions: [button("workflows-keep-mine", { label: "Keep mine", size: "sm", onClick: (cx) => view.keepMine(cx) }, t), button("workflows-take-file", { label: "Take the file's", size: "sm", onClick: (cx) => view.takeFile(cx) }, t)],
    });
  }
  if (view.saveError) notes.push({ id: "save", color: t.blocked, text: view.saveError });
  if (view.preview)
    notes.unshift({
      id: "version",
      color: t.accent,
      icon: "clock",
      text: `The version from ${ago(view.preview.at, scene.now)}, read-only`,
      actions: [
        button("workflows-version-back", { label: "Back", variant: "ghost", size: "sm", onClick: (cx) => view.backFromVersion(cx) }, t),
        button("workflows-version-restore", { label: "Restore", icon: "rotate-cw", variant: "primary", size: "sm", loading: view.busy === "restore", onClick: (cx) => view.restoreVersion(cx) }, t),
      ],
    });
  if (!notes.length) return null;
  return v_flex()
    .id("workflows-notices")
    .absolute()
    .left(16)
    .top(12)
    .max_w(560)
    .gap(6)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .children(
      notes.map((note) =>
        h_flex()
          .id(`workflows-note-${note.id}`)
          .gap(8)
          .px(10)
          .py(6)
          .items_center()
          .rounded(8)
          .bg(t.raised)
          .border_1()
          .border_color(note.color + "66")
          .child(icon(note.icon ?? "exclamation", { size: 12, color: note.color }))
          .child(div().min_w(0).flex_1().text_size(TEXT.base).text_color(note.icon ? t.foreground : note.color).child(note.text))
          .children(note.actions ?? []),
      ),
    );
}

function versionRows(view, scene, t) {
  const now = taskRow("workflows-version-now", { ring: t.done, title: "Now", meta: `the file · ${(view.doc?.workflow.nodes ?? []).length} steps`, hovered: !view.preview, onClick: (cx) => view.backFromVersion(cx) }, t);
  const kept = (view.versions ?? []).map((one) =>
    taskRow(`workflows-version-${one.at}`, { ring: t.dim, title: ago(one.at, scene.now), meta: `${one.why} · ${one.steps} ${one.steps === 1 ? "step" : "steps"}`, hovered: view.preview?.at === one.at, onClick: (cx) => view.showVersion(one, cx) }, t),
  );
  return [now, ...kept];
}

export function drawerLayer(view, scene, t) {
  if (!view.selection().drawer) return null;
  const versions = view.drawerTab === "versions";
  const rows = versions ? versionRows(view, scene, t) : scene.runs.map((one) => {
    const status = view.statusOf(one, scene);
    const look = RUN_LOOK[status] ?? RUN_LOOK.running;
    return taskRow(`workflows-run-${one.id}`, { ring: toneColor(look.tone, t), title: `#${one.number} · ${look.label}`, code: view.spaceName(one.space), meta: [one.worktree?.branch, startedBy(one), runLine(one, status, scene.now)].filter(Boolean).join(" · "), hovered: one.id === scene.run?.id, onClick: () => view.chooseRun(one.id) }, t);
  });
  return card(v_flex().id("workflows-drawer").absolute().top(12).right(12).bottom(12).w(300), t)
    .rounded(14)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .child(
      h_flex()
        .h(40)
        .flex_none()
        .pl(14)
        .pr(8)
        .gap(8)
        .items_center()
        .child(
          nodeSegment(
            "workflows-drawer-tab",
            {
              items: [
                { id: "runs", label: `Runs · ${scene.runs.length}` },
                { id: "versions", label: "Versions" },
              ],
              on: versions ? "versions" : "runs",
              onPick: (tab, cx) => view.pickDrawerTab(tab, cx),
            },
            t,
          ),
        )
        .child(div().flex_1())
        .child(iconButton("workflows-drawer-close", { icon: "x", tooltip: "Close", size: "sm", onClick: () => view.toggleDrawer() }, t)),
    )
    .child(
      v_flex()
        .id("workflows-drawer-rows")
        .flex_1()
        .min_h(0)
        .px(6)
        .pb(6)
        .gap(1)
        .overflow_y_scrollbar()
        .when(!rows.length, (el) => el.child(emptyState({ icon: "play", title: "No runs yet", detail: "Run workflow starts one in a new tab of a space." }, t)))
        .when(versions && view.versions != null && !view.versions.length, (el) => el.child(div().p(10).text_size(TEXT.base).text_color(t.unknown).child("No earlier version yet: one is kept when you open a workflow, every few minutes of editing, and before a change from outside or a restore.")))
        .children(rows),
    );
}
