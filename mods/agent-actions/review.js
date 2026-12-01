import { div } from "gpui-kit";
import { ScrollHandle, v_flex } from "gpui-base";
import { closeOverlay, panes, run, spaces, theme } from "herdr";
import { TEXT, heading, menuItem } from "../../kit/kit.js";
import { REVIEW_NOTES, firstEnabled, nextEnabled, programsIn, reviewOf, reviewRows, reviewTask, tabFolder } from "./logic.js";

const LIST_HEIGHT = 288;
const REVIEW_TAB = "Review";

function message(text, t) {
  return div().px(8).py(6).text_size(TEXT.md).text_color(t.muted).child(text);
}

export class ReviewPopup {
  constructor(given, io, cx) {
    this.io = io;
    this.overlay = given.overlay ?? null;
    this.tab = typeof given.tab === "string" ? given.tab : null;
    this.space = spaces()?.find((space) => space.id === given.space) ?? spaces()?.find((space) => (space.tabs ?? []).some((tab) => tab.id === this.tab)) ?? null;
    this.rows = null;
    this.note = REVIEW_NOTES.loading;
    this.at = 0;
    this.done = false;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      await this.load();
      cx.notify();
    });
  }

  async load() {
    const list = panes() ?? [];
    this.folder = tabFolder(this.tab, list, this.space);
    if (!this.tab || !this.space || !this.folder) {
      this.note = REVIEW_NOTES.repo;
      return;
    }
    const machine = this.space.machine ?? null;
    const [state, known] = await Promise.all([this.io.repoState(this.folder, machine), this.io.agents(machine)]);
    const review = reviewOf(state);
    if (review.note) {
      this.note = review.note;
      return;
    }
    if (!known) {
      this.note = REVIEW_NOTES.agents;
      return;
    }
    const rows = reviewRows(known, review, programsIn(this.tab, list));
    if (rows.length === 0) {
      this.note = REVIEW_NOTES.none;
      return;
    }
    this.review = review;
    this.rows = rows;
    this.at = firstEnabled(rows);
    this.note = null;
  }

  shut() {
    this.done = true;
    if (this.overlay) closeOverlay(this.overlay);
  }

  choose(index) {
    const row = this.rows?.[index];
    if (!row || this.done) return;
    run("tab.new", { space: this.space.id, folder: this.folder, argv: row.argv, task: reviewTask(this.review), name: REVIEW_TAB });
    this.shut();
  }

  key(name) {
    const rows = this.rows ?? [];
    if ((name === "down" || name === "up") && rows.length > 0) {
      this.at = nextEnabled(rows, this.at, name === "down" ? 1 : -1);
      this.scroll.scroll_to_item(this.at);
    } else if (name === "enter") this.choose(this.at);
    else if (name === "escape") this.shut();
    else return false;
    return true;
  }

  render() {
    const t = theme();
    const root = v_flex()
      .id("agent-review")
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        if (this.key(event.key)) cx.notify();
      })
      .size_full()
      .p(5)
      .gap(2)
      .bg(t.popover)
      .text_size(TEXT.lg)
      .child(heading("Review with", t).px(8).pt(4).pb(2));
    if (!this.rows) return root.child(message(this.note, t));
    return root.child(
      v_flex()
        .id("agent-review-rows")
        .max_h(LIST_HEIGHT)
        .gap(2)
        .overflow_y_scrollbar()
        .track_scroll(this.scroll)
        .children(this.rows.map((row, index) => menuItem(`review-${row.id}`, { program: row.program, icon: "bot", label: row.label, description: row.description, selected: index === this.at, onClick: () => this.choose(index) }, t))),
    );
  }
}
