import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, home, layoutOptions, nextCommand, notify, openOverlay, props, run, setShared, shared, theme, window } from "herdr";
import { TEXT, chip, iconButton, limitRow, programIcon } from "../../kit/kit.js";
import { longAgo } from "../../lib/time.js";
import { keepAnswers, nextAsk, percentText, placeOf, POPUP, popupSize, PROGRAMS, programsOf, toTell, USAGE_KEY } from "../../lib/usage.js";
import { askProgram } from "./ask.js";

const USAGE = { name: "usage" };
const TICK_MS = 2000;
const TOLD_KEY = "usage.told";

function readTold() {
  try {
    const told = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "{}");
    return told && typeof told === "object" && !Array.isArray(told) ? told : {};
  } catch {
    return {};
  }
}

function keepTold(told) {
  try {
    localStorage.setItem(TOLD_KEY, JSON.stringify(told));
  } catch {}
}

export default class Usage extends View {
  init(given, cx) {
    const start = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.popup = start.role === POPUP.role;
    if (this.popup || checking()) return;
    this.askAt = 0;
    this.busy = false;
    this.told = readTold();
    if (shared(USAGE_KEY)?.reading) this.share({ reading: false });
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn((cx) => this.listen(cx));
    this.tick(cx);
  }

  share(change) {
    setShared(USAGE_KEY, { ...(shared(USAGE_KEY) ?? {}), ...change });
  }

  async listen(cx) {
    for (;;) {
      const command = await nextCommand();
      if (typeof command !== "string") return;
      if (command === "show") openOverlay({ mod: "usage", kind: "popup", ...popupSize(programsOf(shared(USAGE_KEY), Date.now())), props: { role: POPUP.role } });
      if (command === "read" && !this.busy && placeOf(layoutOptions()) !== "off") {
        this.share({ reading: true });
        this.askAt = 0;
        this.tick(cx);
      }
    }
  }

  tick(cx) {
    if (window()?.visible === false || placeOf(layoutOptions()) === "off") {
      this.paused = true;
      return;
    }
    if (this.paused) {
      this.paused = false;
      const read = PROGRAMS.map(({ id }) => shared(USAGE_KEY)?.[id]?.readAt).filter(Boolean);
      this.askAt = Math.min(this.askAt, read.length ? nextAsk(shared(USAGE_KEY), Math.min(...read)) : 0);
    }
    if (this.busy || Date.now() < this.askAt) return;
    this.busy = true;
    cx.spawn(async () => {
      try {
        await this.ask();
      } finally {
        this.busy = false;
      }
    });
  }

  async ask() {
    const read = await Promise.all(PROGRAMS.map(async ({ id }) => [id, await askProgram(id, { exec, cwd: home() })]));
    const now = Date.now();
    const state = keepAnswers(shared(USAGE_KEY), Object.fromEntries(read), now);
    this.askAt = nextAsk(state, now);
    setShared(USAGE_KEY, state);
    if (placeOf(layoutOptions()) === "off") return;
    const { news, told } = toTell(state, this.told, now);
    if (JSON.stringify(told) !== JSON.stringify(this.told)) {
      this.told = told;
      keepTold(told);
    }
    for (const notice of news) notify({ ...notice, action: { name: `${USAGE.name}.show` } });
  }

  program({ id, name, icon, plan, problem, old, limits }, t) {
    return v_flex()
      .id(`usage-${id}`)
      .flex_none()
      .child(
        h_flex()
          .h(POPUP.head)
          .flex_none()
          .gap(8)
          .items_center()
          .child(programIcon({ icon }, {}, t))
          .child(div().flex_1().text_size(TEXT.lg).font_medium().text_color(t.foreground).child(name))
          .when(plan != null, (el) => el.child(chip(plan, {}, t))),
      )
      .children(limits.map((limit) => limitRow(`usage-${id}-${limit.id}`, { height: POPUP.limit, label: limit.label, value: percentText(limit.percent), percent: limit.percent, tone: limit.tone, mark: limit.passed, note: limit.renews, old }, t)))
      .when(problem != null, (el) => el.child(div().id(`usage-${id}-problem`).h(POPUP.note).flex_none().text_size(TEXT.sm).line_height("15px").text_color(t.blocked).overflow_hidden().tooltip(problem ?? "").child(problem ?? "")));
  }

  render() {
    if (!this.popup) return div();
    const t = theme();
    const now = Date.now();
    const state = shared(USAGE_KEY);
    const programs = programsOf(state, now);
    const reads = programs.map((one) => one.readAt).filter(Boolean);
    const off = placeOf(layoutOptions()) === "off";
    const read = off ? "Off in Settings › Look" : state?.reading ? "Reading…" : reads.length ? `Read ${longAgo(Math.min(...reads), now)}` : "Not read yet";
    return v_flex()
      .id("usage-limits")
      .size_full()
      .pt(POPUP.pad)
      .text_color(t.foreground)
      .child(v_flex().id("usage-programs").flex_1().min_h(0).px(POPUP.pad).overflow_y_scrollbar().children(programs.map((one) => this.program(one, t))))
      .child(
        h_flex()
          .h(POPUP.foot)
          .flex_none()
          .pl(POPUP.pad)
          .pr(6)
          .items_center()
          .border_t_1()
          .border_color(t.border)
          .child(div().flex_1().text_size(TEXT.sm).text_color(t.dim).child(read))
          .when(!off && !state?.reading, (el) => el.child(iconButton("usage-read", { icon: "refresh-cw", size: "sm", tooltip: "Read again", onClick: () => run(`${USAGE.name}.read`) }, t))),
      );
  }
}
