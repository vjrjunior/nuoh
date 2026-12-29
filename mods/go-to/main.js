import { View, div } from "gpui-kit";
import { h_flex, InputState, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, focused, hc, layout, machines, panes, props, run, settings, shared, spaces, terminals, theme, window } from "herdr";
import { CONTROL, TEXT, agentAvatar, agentRow, answerButtons, input, keyHint, menuItem, sectionHead, statusChip } from "../../kit/kit.js";
import { ageOf } from "../../lib/agent-since.js";
import { agentTitle, tabTitle } from "../../lib/agent-title.js";
import { keyLabel } from "../../lib/key-label.js";
import { VIEWS, WORKSPACE, activeView } from "../../lib/layout-tree.js";
import { avatarLook, spaceColor } from "../../lib/space-colors.js";
import { shortAgo } from "../../lib/time.js";
import { answer, canApprove, questionOf, requestOf, tailOf } from "./ask.js";
import { firstKey, keepKey, moveKey, nextToAnswer, rowsOf, windowOf } from "./rows.js";

const PLACES = { name: "places" };
const LIST_HEIGHT = 300;
const PREVIEW_HEIGHT = 168;
const SETTLE_MS = 100;
const TICK_MS = 500;
const LINE = "15px";
const ENTER = {
  head: "Enter shows or hides the idle agents",
  tab: "Enter goes to this tab, Ctrl D closes it",
  "new-tab": "Enter opens a tab in the space you are in",
  "new-space": "Enter opens a new space",
};
const NOTES = {
  changed: "It changed: read it again before you answer",
  unread: "Couldn't read its screen, so nothing was sent",
  failed: "Couldn't send the answer",
};

async function readScreen(address) {
  const result = await hc(["read", address, "--lines", "0"]).catch(() => null);
  return result?.code === 0 ? result.stdout : null;
}

const mac = () => (window()?.platform ?? "macos") === "macos";
const modKey = () => (mac() ? "cmd" : "ctrl");

const sendKey = async (address, key) => (await hc(["keys", address, key]).catch(() => null))?.code === 0;

export default class GoTo extends View {
  init(given, cx) {
    this.overlay = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) }.overlay;
    this.filter = "";
    this.idleOpen = false;
    this.scroll = 0;
    this.reveal = true;
    this.answered = new Map();
    this.preview = { key: null };
    this.turn = 0;
    this.note = null;
    this.sending = false;
    this.input = InputState.new({ placeholder: "Go to an agent, tab or space…" });
    this.rows = this.list();
    this.key = firstKey(this.rows, focused()?.tab);
    this.input.on("change", (_event, cx) => {
      const typed = this.input.value();
      const cleared = typed.trim() === "";
      this.filter = typed;
      this.rows = this.list();
      this.choose(cleared ? firstKey(this.rows, focused()?.tab) : firstKey(this.rows, null), cx);
    });
    this.input.on("submit", (event, cx) => {
      if (event?.secondary) this.reply("enter", cx);
      else this.open(this.row(), cx);
    });
    if (checking()) return;
    this.input.focus();
    this.look(cx);
    cx.timer.every(TICK_MS, (cx) => this.look(cx));
  }

  list() {
    const all = panes() ?? [];
    const names = (machines() ?? []).filter((machine) => machine.name && machine.layout === "ready").map((machine) => machine.name);
    return rowsOf({
      agents: agents() ?? [],
      terminals: terminals() ?? [],
      spaces: spaces() ?? [],
      machines: names,
      since: (agent) => ageOf(agent, null),
      titleOf: (agent, tab) => agentTitle(agent, tab),
      tabTitleOf: (tab) => tabTitle(tab, all),
      filter: this.filter,
      idleOpen: this.idleOpen,
    });
  }

  row() {
    return this.rows.find((row) => row.key === this.key) ?? null;
  }

  requestFor(address) {
    const seq = (agents() ?? []).find((agent) => agent.address === address)?.seq ?? null;
    return requestOf((terminals() ?? []).find((terminal) => terminal.address === address), seq);
  }

  wasAnswered(address) {
    return this.answered.has(address) && this.answered.get(address) === this.requestFor(address)?.key;
  }

  choose(key, cx) {
    this.key = key;
    this.reveal = true;
    this.note = null;
    this.look(cx);
    cx.notify();
  }

  look(cx) {
    const agent = this.row()?.agent ?? null;
    const request = agent ? this.requestFor(agent.address) : null;
    const key = agent ? JSON.stringify([agent.address, agent.status, request?.key ?? null]) : null;
    if (key === this.preview.key) return;
    const turn = ++this.turn;
    this.preview = { key, address: agent?.address ?? null, request, lines: null, loading: agent != null };
    if (!agent) return;
    cx.spawn(async (cx) => {
      await cx.sleep(SETTLE_MS);
      if (turn !== this.turn) return;
      const screen = await readScreen(agent.address);
      if (turn !== this.turn) return;
      this.preview = { ...this.preview, lines: screen == null ? null : tailOf(screen), loading: false };
      cx.notify();
    });
  }

  answers(row) {
    const { address, request, lines } = this.preview;
    if (!row?.agent || row.agent.address !== address || request == null || lines == null || this.wasAnswered(address)) return null;
    return { approve: canApprove(request, lines) };
  }

  reply(press, cx) {
    const allowed = this.answers(this.row());
    if (!allowed || this.sending || (press === "enter" && !allowed.approve)) return;
    const { address, request, lines } = this.preview;
    this.sending = true;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const result = await answer({ address, key: request.key, lines, press }, { request: () => this.requestFor(address), read: readScreen, send: sendKey }).catch(() => "failed");
      this.sending = false;
      if (result === "sent") {
        this.answered.set(address, request.key);
        const next = nextToAnswer(this.rows, (one) => this.wasAnswered(one));
        if (next == null) return closeOverlay(this.overlay);
        this.choose(next, cx);
        return;
      }
      if (this.preview.address === address) {
        this.preview = { key: null };
        this.look(cx);
        this.note = NOTES[result];
      }
      cx.notify();
    });
  }

  open(row, cx) {
    if (!row) return;
    if (row.kind === "head") {
      this.idleOpen = !this.idleOpen;
      this.rows = this.list();
      this.choose(row.key, cx);
      this.input.focus();
      return;
    }
    closeOverlay(this.overlay);
    if (row.kind === "new-tab") return run(`${PLACES.name}.tab`);
    if (row.kind === "new-space") return row.machine ? run("space.new", { machine: row.machine }) : run("mod.open", PLACES);
    if (activeView(layout()) !== WORKSPACE) run("layout.select", { stack: VIEWS, child: WORKSPACE });
    if (row.agent?.pane) run("pane.focus", { pane: row.agent.pane });
    else if (row.agent) run("terminal.peek", { terminal: row.agent.address });
    else run("tab.select", { id: row.tab });
  }

  keyDown(event, cx) {
    const { control, platform } = event.modifiers ?? {};
    if (event.key === "escape") return closeOverlay(this.overlay);
    if (event.key === "." && (mac() ? platform : control)) return this.reply("esc", cx);
    if (event.key === "d" && control) {
      const tab = this.row()?.tab;
      if (!tab) return;
      closeOverlay(this.overlay);
      run("tab.close", { id: tab });
      return;
    }
    if (event.key === "down") this.choose(moveKey(this.rows, this.key, 1), cx);
    else if (event.key === "up") this.choose(moveKey(this.rows, this.key, -1), cx);
  }

  draw(row, now, colors, t) {
    const selected = row.key === this.key;
    const onClick = (cx) => this.open(row, cx);
    if (row.kind === "head") {
      const head = sectionHead(`go-to-${row.key}`, { label: row.label, count: row.count, open: row.open, alert: row.alert, onClick: row.folds ? onClick : undefined }, t);
      return selected ? head.bg(t.foreground + "0D") : head;
    }
    if (row.kind === "agent") {
      const { agent, space } = row;
      const when = ageOf(agent, null);
      return agentRow(
        `go-to-${row.key}`,
        {
          avatar: agentAvatar({ name: agent.space_name ?? "", look: avatarLook(space, colors, t), program: agent.program }, t),
          name: row.title,
          machine: space?.machine ?? null,
          chip: statusChip(agent.status, t),
          time: when > 0 ? shortAgo(when, now) : null,
          title: [agent.space_name, agent.program?.name].filter(Boolean).join(" · "),
          selected,
        },
        t,
      ).on_click((_event, cx) => onClick(cx));
    }
    if (row.kind === "tab") {
      return menuItem(`go-to-${row.key}`, { dot: spaceColor(row.space, colors, t), label: `${row.space.name} › ${row.title}`, detail: row.space.machine ?? null, selected, onClick }, t);
    }
    return menuItem(`go-to-${row.key}`, { icon: "plus", label: row.title, selected, onClick }, t);
  }

  previewBox(row, t) {
    const { address, request, lines, loading } = this.preview;
    const box = v_flex().id("go-to-preview").h(PREVIEW_HEIGHT).flex_none().overflow_hidden().px(10).py(8).gap(6).rounded(8).bg(t.background);
    if (!row?.agent || row.agent.address !== address) {
      return box.child(div().text_size(TEXT.base).text_color(t.dim).child(ENTER[row?.kind] ?? ""));
    }
    const question = questionOf(request, row.agent.status);
    return box
      .when(question != null, (el) => el.child(div().id("go-to-question").flex_none().max_h(34).overflow_hidden().text_size(TEXT.lg).line_height("17px").font_medium().text_color(t.foreground).tooltip(question ?? "").child(question ?? "")))
      .when(lines == null, (el) => el.child(div().text_size(TEXT.base).text_color(t.dim).child(loading ? "Reading its screen…" : "Can't read its screen")))
      .when(lines != null, (el) =>
        el.child(
          v_flex()
            .flex_1()
            .min_h(0)
            .overflow_hidden()
            .justify_end()
            .font_family(settings().font_family ?? "Geist Mono")
            .text_size(TEXT.sm)
            .line_height(LINE)
            .text_color(t.muted)
            .children((lines ?? []).map((line) => div().flex_none().h(15).truncate().child(line || " "))),
        ),
      );
  }

  footer(row, t) {
    const allowed = this.answers(row);
    const hints = [
      { keys: "↵", label: "open" },
      { keys: "↑↓", label: "choose" },
      { keys: "esc", label: "close" },
    ];
    const keys = [".", "enter"].map((key) => keyLabel(`${modKey()}-${key}`, window()?.platform ?? "macos"));
    return h_flex()
      .flex_none()
      .h(CONTROL.row)
      .px(8)
      .gap(12)
      .items_center()
      .text_size(TEXT.sm)
      .text_color(t.dim)
      .children(this.note ? [div().text_color(t.blocked).child(this.note)] : hints.map((hint) => keyHint({ ...hint, tone: "dim" }, t)))
      .child(div().flex_1())
      .when(allowed != null, (el) =>
        el.child(answerButtons("go-to-answer", { keys, onInterrupt: (cx) => this.reply("esc", cx), onApprove: allowed?.approve ? (cx) => this.reply("enter", cx) : null }, t)),
      );
  }

  render() {
    const t = theme();
    const now = Date.now();
    const colors = shared("space.colors");
    const before = this.rows;
    this.rows = this.list();
    this.key = keepKey(this.rows, before, this.key);
    const { scroll, shown } = windowOf(this.rows, { scroll: this.scroll, height: LIST_HEIGHT, key: this.reveal ? this.key : null });
    this.scroll = scroll;
    const row = this.row();
    return v_flex()
      .id("go-to")
      .w_full()
      .p(6)
      .gap(6)
      .bg(t.popover)
      .text_color(t.foreground)
      .on_key_down((event, cx) => this.keyDown(event, cx))
      .child(input(this.input, t, { kind: "search" }))
      .child(
        div()
          .id("go-to-list")
          .relative()
          .flex_none()
          .h(LIST_HEIGHT)
          .overflow_hidden()
          .on_scroll_wheel((event, cx) => {
            this.scroll -= event.delta.y;
            this.reveal = false;
            cx.notify();
          })
          .when(this.rows.length === 0, (el) => el.child(div().px(8).py(10).text_size(TEXT.base).text_color(t.dim).child("Nothing matches")))
          .children(shown.map(({ row, top }) => div().absolute().left(0).right(0).top(top).h(row.height).child(this.draw(row, now, colors, t)))),
      )
      .child(this.previewBox(row, t))
      .child(this.footer(row, t));
  }
}
