import { View, div } from "gpui-kit";
import { h_flex, InputState, ScrollHandle, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, focused, panes, props, setShared, settings, shared, spaces, theme } from "herdr";
import { fileIcon } from "../../kit/file-icons.js";
import { CONTROL, TEXT, heading, input, menuItem } from "../../kit/kit.js";
import { ALL_FILES, locate, parseAllFiles, placeKey } from "../../lib/find-files.js";
import { openFile } from "../../lib/open-file.js";
import { folderOf, nameOf } from "../../lib/paths.js";
import { listFor, RECENT_KEY, recentIn, remember } from "./logic.js";

const LIST_HEIGHT = 320;
const TITLE_ROWS = 1;

export default class GoToFile extends View {
  init(given, cx) {
    this.overlay = { ...(props() ?? {}), ...(given ?? {}) }.overlay;
    this.where = locate(focused(), panes(), spaces()?.find((space) => space.active));
    this.root = null;
    this.files = null;
    this.failed = false;
    this.recent = [];
    this.at = 0;
    this.list = { paths: [], recent: true, line: null, column: null };
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Go to a file…" });
    this.input.on("change", (_event, cx) => {
      this.at = 0;
      this.rank();
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on("submit", () => this.choose(this.list.paths[this.at]));
    if (checking()) return;
    this.input.focus();
    this.load(cx);
  }

  load(cx) {
    const { cwd, machine } = this.where;
    if (!cwd) return;
    cx.spawn(async (cx) => {
      const result = await exec("sh", ["-c", ALL_FILES], { cwd, on: machine }).catch(() => null);
      const { root, files } = parseAllFiles(result?.code === 0 ? result.stdout : "");
      this.failed = !root;
      this.root = root;
      this.files = files;
      this.place = placeKey(machine, root);
      this.recent = recentIn(shared(RECENT_KEY), this.place, files);
      this.rank();
      cx.notify();
    });
  }

  rank() {
    this.list = listFor(this.files ?? [], this.recent, this.input.value());
  }

  choose(relative) {
    if (!relative) return;
    const { cwd, machine, pane } = this.where;
    const { line, column } = this.list;
    setShared(RECENT_KEY, remember(shared(RECENT_KEY), this.place, relative));
    openFile({ root: this.root, relative, cwd, on: machine }, { pane, line, column });
    closeOverlay(this.overlay);
  }

  move(by, cx) {
    const count = this.list.paths.length;
    if (count === 0) return;
    this.at = (this.at + by + count) % count;
    this.scroll.scroll_to_item(this.at === 0 ? 0 : this.at + (this.list.recent ? TITLE_ROWS : 0));
    cx.notify();
  }

  note() {
    if (!this.where.cwd) return "No folder to look in";
    if (this.failed) return "Couldn't list the files here";
    if (!this.files) return "Listing the files…";
    if (this.list.paths.length > 0) return null;
    return this.list.recent ? "Type some of a file's name. The ones you open show here." : "No file matches";
  }

  render() {
    const t = theme();
    const light = settings().dark === false;
    const { paths, recent } = this.list;
    const note = this.note();
    return v_flex()
      .id("go-to-file")
      .w_full()
      .p(6)
      .gap(6)
      .bg(t.popover)
      .text_color(t.foreground)
      .on_key_down((event, cx) => {
        if (event.key === "escape") closeOverlay(this.overlay);
        else if (event.key === "down") this.move(1, cx);
        else if (event.key === "up") this.move(-1, cx);
      })
      .child(input(this.input, t, { kind: "search" }))
      .child(
        v_flex()
          .id("go-to-file-list")
          .flex_none()
          .h(LIST_HEIGHT)
          .overflow_y_scrollbar()
          .track_scroll(this.scroll)
          .when(note !== null, (el) => el.child(div().px(8).py(10).text_size(TEXT.base).text_color(t.dim).child(note ?? "")))
          .when(note === null && recent, (el) => el.child(div().px(8).pt(4).pb(2).child(heading("Recent", t))))
          .children(
            paths.map((path, index) =>
              menuItem(`go-to-file-${index}`, { image: fileIcon(path, { light }), label: nameOf(path), detail: folderOf(path), selected: index === this.at, onClick: () => this.choose(path) }, t),
            ),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .h(CONTROL.small)
          .px(8)
          .gap(12)
          .items_center()
          .text_size(TEXT.sm)
          .text_color(t.dim)
          .child("↵ open")
          .child("↑↓ choose")
          .child("esc close"),
      );
  }
}
