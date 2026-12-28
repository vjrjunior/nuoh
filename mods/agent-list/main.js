import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, focused, hc, layout, layoutOptions, openOverlay, props, run, setAgentOrder, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { CONTROL, ICON_SIZE, TEXT, agentAvatar, agentRow, answerButtons, avatar, cardHeader, groupHead, icon, iconButton, menuItem, programIcon, sectionHead, statusChip, statusDot, usageRow } from "../../kit/kit.js";
import { avatarLook } from "../../lib/space-colors.js";
import { isNarrow } from "../../lib/layout-tree.js";
import { agentTitle } from "../../lib/agent-title.js";
import { ageOf, loadChanged, saveChanged, track } from "../../lib/agent-since.js";
import { shortAgo } from "../../lib/time.js";
import { STOPS_KEY, stopLine } from "../../lib/claude-stop.js";
import { mostUrgent } from "../../lib/urgency.js";
import { percentText, placeOf, POPUP, popupSize, programsOf, rowTip as usageTip, USAGE_KEY } from "../../lib/usage.js";
import {
  FOLDS,
  IDLE_OPEN,
  PENDING_PINS,
  READ_MS,
  SORTS,
  SORT_KEY,
  activity,
  arrange,
  crowdedTabs,
  groupsOf,
  helpersFolded,
  keepFold,
  kidStatus,
  loadSteps,
  machineOf,
  needsHelp,
  needsYou,
  pruneFolds,
  readScreens,
  readStore,
  rowTip,
  saveSteps,
  screenPlan,
  screenStuck,
  sectionsOf,
  settlePins,
  sortOf,
  stepOf,
  trackSteps,
  waitsOnHelpers,
  withPending,
  writeStore,
} from "./logic.js";

const SUB_ROW = 26;
const AVATAR = 30;
const AVATAR_RADIUS = 8;
const SUB_ICON = 14;
const NARROW_ROW = 38;
const DOT = 10;
const REDRAW = 30000;
const SORT_POPUP = { width: 200, height: 102 };
const EMPTY = "No agent status yet. Agents show up here when they report their status.";
const EMPTY_TIP = "An agent inside tmux, or an older version of one, may not report its status.";
const STEP_TONE = { fresh: "muted", quiet: "dim", stuck: "blocked" };

async function screenOf(address) {
  const result = await hc(["read", address, "--lines", "0"]);
  return result?.code === 0 ? result.stdout : null;
}

export default class AgentList extends View {
  init(given, cx) {
    this.menu = Boolean({ ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) }.sortMenu);
    if (this.menu) return;
    this.changed = loadChanged();
    this.steps = loadSteps();
    this.folds = readStore(null, FOLDS, {});
    this.idleOpen = readStore(null, IDLE_OPEN, false) === true;
    this.pending = readStore(null, PENDING_PINS, {});
    this.closed = new Set();
    this.doing = new Map();
    this.screens = {};
    this.reading = false;
    this.readScreen = screenOf;
    this.hovered = null;
    if (!checking()) for (const [terminal, pinned] of Object.entries(this.pending)) run("terminal.pin", { terminal, pinned });
    cx.timer.every(REDRAW, (cx) => cx.notify());
    if (!checking()) cx.timer.every(READ_MS, (cx) => this.look(cx));
  }

  look(cx) {
    if (this.reading || window()?.visible === false) return;
    const now = Date.now();
    const plan = screenPlan(agents() ?? [], terminals() ?? [], this.steps, this.screens, now);
    this.screens = plan.screens;
    if (plan.due.length === 0) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        const next = await readScreens(this.screens, plan.due, this.readScreen, now);
        const flipped = plan.due.some(({ address, at }) => screenStuck(next[address], at) !== screenStuck(this.screens[address], at));
        this.screens = next;
        if (flipped) cx.notify();
      } finally {
        this.reading = false;
      }
    });
  }

  since(agent) {
    return ageOf(agent, this.changed);
  }

  stamp(list, now) {
    const next = track(this.changed, list, now);
    if (next.dirty) {
      this.changed = next.changed;
      saveChanged(this.changed);
    }
    const all = terminals() ?? [];
    const reports = new Map(all.map((terminal) => [terminal.address, stepOf(terminal)]));
    const steps = trackSteps(this.steps, list.map((agent) => ({ address: agent.address, status: agent.status, step: reports.get(agent.address) ?? null })), now);
    if (steps.dirty) {
      this.steps = steps.steps;
      saveSteps(this.steps);
    }
    const listed = new Map(list.map((agent) => [agent.address, agent.status]));
    this.doing = new Map(
      list.map((agent) => [
        agent.address,
        activity({
          status: agent.status,
          step: reports.get(agent.address) ?? null,
          at: this.steps[agent.address]?.at,
          now,
          waiting: agent.status === "working" && waitsOnHelpers(all, agent.address, listed),
          screen: this.screens[agent.address],
        }),
      ]),
    );
    const folds = pruneFolds(this.folds, new Set(list.map((agent) => agent.address)), now);
    if (folds !== this.folds) {
      this.folds = folds;
      writeStore(null, FOLDS, folds);
    }
  }

  settle(reported) {
    const pending = settlePins(this.pending, reported);
    if (pending === this.pending) return;
    this.pending = pending;
    writeStore(null, PENDING_PINS, pending);
  }

  sortMenu(t) {
    const on = sortOf(shared(SORT_KEY)).id;
    return v_flex()
      .id("sort-menu")
      .size_full()
      .p(4)
      .gap(1)
      .bg(t.popover)
      .child(div().px(8).pt(4).pb(6).text_size(TEXT.sm).text_color(t.dim).child("Sort agents"))
      .children(
        SORTS.map((sort) =>
          menuItem(
            `sort-${sort.id}`,
            {
              icon: sort.icon,
              label: sort.label,
              check: sort.id === on,
              onClick: () => {
                setShared(SORT_KEY, sort.id);
                closeOverlay(props()?.overlay);
              },
            },
            t,
          ),
        ),
      );
  }

  face(agent, colors, t) {
    return agentAvatar({ name: agent.space_name, look: avatarLook({ id: agent.space }, colors, t), program: agent.program }, t);
  }

  pin(agent, t) {
    return iconButton(
      `pin-${agent.address}`,
      {
        icon: agent.pinned ? "pin-off" : "pin",
        tooltip: agent.pinned ? "Unpin" : "Pin to the top",
        color: t.dim,
        size: "xs",
        stop: true,
        onClick: (cx) => {
          this.pending = { ...this.pending, [agent.address]: !agent.pinned };
          writeStore(null, PENDING_PINS, this.pending);
          run("terminal.pin", { terminal: agent.address, pinned: !agent.pinned });
          this.hovered = null;
          cx?.notify();
        },
      },
      t,
    );
  }

  answer(agent, keys) {
    run("terminal.send_key", { keys, terminal: agent.address });
  }

  folded(agent, kids) {
    return !needsHelp(kids, this.listed) && helpersFolded(agent.address, this.folds, layoutOptions()?.helpers);
  }

  fold(agent, kids, t) {
    const forced = needsHelp(kids, this.listed);
    const open = !this.folded(agent, kids);
    const top = mostUrgent(kids.map((kid) => kidStatus(kid.terminal, this.listed)));
    return h_flex()
      .id(`fold-${agent.address}`)
      .flex_none()
      .h(CONTROL.tiny)
      .px(3)
      .gap(3)
      .items_center()
      .rounded(4)
      .text_size(TEXT.sm)
      .text_color(open ? t.dim : (t[top] ?? t.dim))
      .tooltip(forced ? "A helper needs you" : open ? "Hide helpers" : "Show helpers")
      .when(forced, (el) => el.opacity(0.4))
      .when(!forced, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (forced) return;
        this.folds = keepFold(this.folds, agent.address, open, Date.now());
        writeStore(null, FOLDS, this.folds);
        cx.notify();
      })
      .child(icon(open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm }))
      .when(!open, (el) => el.child(String(kids.length)));
  }

  row(agent, { title, kids, colors, now, grouped }, t) {
    const doing = this.doing.get(agent.address) ?? null;
    const stopped = !doing && (agent.status === "idle" || agent.status === "done") ? stopLine((shared(STOPS_KEY) ?? {})[agent.address], now) : null;
    const when = doing?.at ?? this.since(agent);
    const hovered = this.hovered === agent.address;
    const machine = machineOf(agent.address);
    const answering = hovered && agent.status === "blocked";
    const aside = [
      ...(kids.length > 0 ? [this.fold(agent, kids, t)] : []),
      ...(answering ? [answerButtons(`answer-${agent.address}`, { onInterrupt: () => this.answer(agent, "escape"), onApprove: () => this.answer(agent, "enter") }, t)] : []),
      ...(hovered ? [this.pin(agent, t)] : agent.pinned ? [icon("pin", { size: ICON_SIZE.sm, color: t.dim })] : []),
    ];
    return agentRow(
      `ag-${agent.address}`,
      {
        avatar: this.face(agent, colors, t),
        name: grouped ? title : agent.space_name || title,
        machine,
        chip: answering ? null : statusChip(agent.status, t),
        aside,
        time: !hovered && when > 0 ? shortAgo(when, now) : null,
        timeColor: doing ? t[STEP_TONE[doing.tone]] : null,
        title: doing?.line ?? stopped ?? (grouped ? agent.program?.name || title : title),
        titleColor: stopped ? t.blocked : null,
        selected: agent.focused,
      },
      t,
    )
      .tooltip(rowTip({ space: agent.space_name, title, machine }))
      .on_hover((on, cx) => {
        if (on) this.hovered = agent.address;
        else if (this.hovered === agent.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: agent.pane }));
  }

  subRow({ terminal, lines }, shown, t) {
    const status = kidStatus(terminal, this.listed);
    const kept = this.listed.has(terminal.address);
    const pic = programIcon(terminal.program, { size: SUB_ICON }, t);
    const lit = shown === terminal.address;
    return h_flex()
      .id(`sub-${terminal.address}`)
      .h(SUB_ROW)
      .flex_none()
      .pl(22)
      .pr(8)
      .items_center()
      .rounded(8)
      .text_size(TEXT.lg)
      .when(lit, (el) => el.bg(t.foreground + "0F"))
      .hover((s) => s.bg(t.hover))
      .on_click(() => (kept ? run("pane.focus", { terminal: terminal.address }) : run("terminal.peek", { terminal: terminal.address })))
      .children(
        lines.map((line) =>
          div()
            .self_start()
            .mt(-4)
            .w(9)
            .h(17)
            .mr(4)
            .flex_none()
            .when(Boolean(line), (el) => el.border_l(1.5).border_color(t.input))
            .when(line === "└" || line === "├", (el) => el.border_b(1.5).rounded_bl(6)),
        ),
      )
      .when(pic != null, (el) => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(lit ? t.foreground : t.muted).child(terminal.name || terminal.template || terminal.program?.name || terminal.address))
      .child(statusDot(t[status] ?? t.dim, { size: 7, hollow: status === "idle" }));
  }

  narrowRow(agent, colors, title, t) {
    const dot = agent.status === "idle" ? null : t[agent.status];
    return h_flex()
      .id(`ag-${agent.address}`)
      .h(NARROW_ROW)
      .flex_none()
      .mx(3)
      .items_center()
      .justify_center()
      .rounded(8)
      .when(agent.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(rowTip({ space: agent.space_name || agent.address, title, machine: machineOf(agent.address) }))
      .on_click(() => run("pane.focus", { pane: agent.pane }))
      .child(
        div()
          .relative()
          .size(AVATAR)
          .flex_none()
          .child(avatar(agent.space_name, avatarLook({ id: agent.space }, colors, t), { size: AVATAR, radius: AVATAR_RADIUS, textSize: TEXT.base }))
          .when(dot != null, (el) => el.child(statusDot(dot, { size: DOT }).absolute().top(-3).right(-3).border(2).border_color(t.surface))),
      );
  }

  header(count, blocked, sort, t) {
    return cardHeader("agents-head", { icon: "bot", label: "Agents", count }, t).child(
      h_flex()
        .gap(4)
        .items_center()
        .when(blocked > 0, (el) => el.child(statusChip("blocked", t, { label: `${blocked} needs you` })))
        .child(
          iconButton(
            "ag-sort",
            {
              icon: "list-filter",
              tooltip: `Sort agents: ${sort.label}`,
              color: t.muted,
              onClick: () => openOverlay({ mod: "agent-list", kind: "popup", width: SORT_POPUP.width, height: SORT_POPUP.height, props: { sortMenu: true } }),
            },
            t,
          ),
        ),
    );
  }

  usage(narrow, now, t) {
    const programs = placeOf(layoutOptions()) === "agents" ? programsOf(shared(USAGE_KEY), now) : [];
    if (programs.length === 0) return null;
    const open = () => openOverlay({ mod: "usage", kind: "popup", ...popupSize(programs), props: { role: POPUP.role } });
    return v_flex()
      .id("ag-usage")
      .flex_none()
      .py(4)
      .border_t_1()
      .border_color(t.border)
      .children(
        programs.map(({ id, icon: picture, top, old, ...one }) =>
          usageRow(`ag-usage-${id}`, { icon: picture, value: percentText(top?.percent), percent: top?.percent, tone: top?.tone, left: top?.left, old, narrow, tooltip: usageTip({ ...one, top }), onClick: open }, t),
        ),
      );
  }

  sectionOpen(id) {
    return id === "idle" ? this.idleOpen : !this.closed.has(id);
  }

  toggleSection(id, cx) {
    if (id === "idle") {
      this.idleOpen = !this.idleOpen;
      writeStore(null, IDLE_OPEN, this.idleOpen);
    } else if (this.closed.has(id)) this.closed.delete(id);
    else this.closed.add(id);
    cx?.notify();
  }

  blocks(rows, { urgency, trees, sort, tabs, crowded, colors, now }, t) {
    const shown = focused()?.terminal ?? null;
    const order = [];
    const drawRows = (list, grouped) =>
      list.flatMap((agent) => {
        order.push(agent.address);
        const kids = trees.get(agent.address) ?? [];
        const row = this.row(agent, { title: agentTitle(agent, tabs.get(agent.tab), crowded.has(agent.tab)), kids, colors, now, grouped }, t);
        return this.folded(agent, kids) ? [row] : [row, ...kids.map((kid) => this.subRow(kid, shown, t))];
      });
    const section = (id, head, list, grouped) => {
      const open = this.sectionOpen(id);
      if (!open) order.push(...list.map((agent) => agent.address));
      return [head(open), ...(open ? drawRows(list, grouped) : [])];
    };
    if (sort.id === "priority") {
      const drawn = sectionsOf(rows, urgency).flatMap((part) =>
        section(part.id, (open) => sectionHead(`section-${part.id}`, { label: part.label, count: part.rows.length, open, alert: part.alert, onClick: (cx) => this.toggleSection(part.id, cx) }, t), part.rows, false),
      );
      return { drawn, order };
    }
    const pinned = rows.filter((agent) => agent.pinned);
    const drawn = [
      ...(pinned.length > 0
        ? section("pinned", (open) => sectionHead("section-pinned", { label: "Pinned", count: pinned.length, open, onClick: (cx) => this.toggleSection("pinned", cx) }, t), pinned, false)
        : []),
      ...groupsOf(rows, urgency).flatMap((group) =>
        section(
          `space-${group.space}`,
          (open) =>
            groupHead(
              `group-${group.space}`,
              { name: group.name, look: avatarLook({ id: group.space }, colors, t), count: group.rows.length, open, urgent: group.urgent, onClick: (cx) => this.toggleSection(`space-${group.space}`, cx) },
              t,
            ),
          group.rows,
          true,
        ),
      ),
    ];
    return { drawn, order };
  }

  render() {
    const t = theme();
    if (this.menu) return this.sortMenu(t);
    const narrow = isNarrow(layout());
    const sort = sortOf(shared(SORT_KEY));
    const now = Date.now();
    const reported = agents() ?? [];
    this.settle(reported);
    const list = withPending(reported, this.pending);
    this.stamp(list, now);
    const { rows, trees, listed, urgency } = arrange(list, terminals(), { sort: sort.id, since: (agent) => this.since(agent), narrow });
    this.listed = listed;
    const colors = shared("space.colors");
    const tabs = new Map(spaces().flatMap((space) => space.tabs ?? []).map((tab) => [tab.id, tab]));
    const crowded = crowdedTabs(list);
    const usage = this.usage(narrow, now, t);
    if (narrow) {
      setAgentOrder(rows.map((agent) => agent.address));
      return v_flex()
        .id("agent-list")
        .size_full()
        .min_h(0)
        .child(v_flex().id("ag-list").flex_1().min_h(0).py(6).gap(2).overflow_y_scrollbar().children(rows.map((agent) => this.narrowRow(agent, colors, agentTitle(agent, tabs.get(agent.tab), crowded.has(agent.tab)), t))))
        .when(usage != null, (el) => el.child(usage));
    }
    const { drawn, order } = this.blocks(rows, { urgency, trees, sort, tabs, crowded, colors, now }, t);
    setAgentOrder(order);
    return v_flex()
      .id("agent-list")
      .size_full()
      .min_h(0)
      .text_size(TEXT.xl)
      .child(this.header(list.length, needsYou(rows, urgency), sort, t))
      .when(rows.length === 0, (el) => el.child(div().id("ag-empty").px(14).text_size(TEXT.base).text_color(t.dim).tooltip(EMPTY_TIP).child(EMPTY)))
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(6).pb(6).gap(2).overflow_y_scrollbar().children(drawn))
      .when(usage != null, (el) => el.child(usage));
  }
}
