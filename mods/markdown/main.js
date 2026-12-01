import { View, div, image } from "gpui-kit";
import { h_flex, ScrollHandle, TextView, v_flex } from "gpui-base";
import { exec, home, nextCommand, notify, props, readTextFile, settings, shared, theme, watchFolder } from "herdr";
import { fileIcon } from "../../kit/file-icons.js";
import { ICON_SIZE, button, iconButton } from "../../kit/kit.js";
import { anchorIn, lineOf, REQUEST } from "../../lib/open-markdown.js";
import { folderOf, nameOf, shortFolder } from "../../lib/paths.js";
import { anchorLine, linkTarget, markdownBlocks, noHeading } from "./logic.js";
import { Picker } from "./picker.js";

const EDITOR = { name: "Open", argv: ["open"] };
const READING = { width: 760, text: 14 };
const REVEAL_MS = 40;
const GAP_ABOVE = { text: 10, heading: [28, 30, 23, 20, 18, 17] };

const gapAbove = (block) => (block.heading ? GAP_ABOVE.heading[block.heading - 1] : GAP_ABOVE.text);

function message(text, t) {
  return div().p(16).text_size(12).text_color(t.dim).child(text);
}

export default class Markdown extends View {
  init(given, cx) {
    const start = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    const file = start.file;
    if (start.overlay && !file) {
      this.picker = new Picker(start, cx);
      return;
    }
    this.history = [];
    this.reads = 0;
    this.watches = 0;
    this.dir = null;
    this.watching = null;
    this.file = null;
    this.scroll = ScrollHandle.new();
    if (typeof file === "string" && file) this.show(file, cx, lineOf(start.line), anchorIn(start.anchor));
    this.listen(cx);
  }

  listen(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (typeof command !== "string") return;
        if (command !== "show") continue;
        const request = shared(REQUEST);
        if (!request?.file || request.at === this.taken) continue;
        this.taken = request.at;
        const line = lineOf(request.line);
        const anchor = anchorIn(request.anchor);
        if (request.file === this.file) {
          if (anchor) this.jump(anchor, cx);
          else if (line) this.goTo(line, cx);
          continue;
        }
        if (this.file) this.history.push(this.file);
        this.show(request.file, cx, line, anchor);
      }
    });
  }

  show(file, cx, line = null, anchor = null) {
    this.file = file;
    this.blocks = null;
    this.raw = undefined;
    this.missing = false;
    this.anchor = anchor;
    this.line = line;
    this.marked = Boolean(line);
    this.revealing = Boolean(line);
    this.reload(cx);
    this.watch(folderOf(file), cx);
    cx.notify();
  }

  reload(cx) {
    const file = this.file;
    if (!file) return;
    const ticket = ++this.reads;
    cx.spawn(async (cx) => {
      let text = null;
      try {
        text = await readTextFile(file);
      } catch {}
      if (ticket !== this.reads || text === this.raw) return;
      this.raw = text;
      this.missing = text == null;
      if (this.anchor && text != null) this.place();
      this.arrange();
      if (this.revealing && this.blocks) {
        this.revealing = false;
        this.reveal(cx);
      }
      cx.notify();
    });
  }

  arrange() {
    const laid = this.raw == null ? null : markdownBlocks(this.raw, this.line);
    this.blocks = laid?.blocks ?? null;
    this.mark = laid?.mark ?? null;
  }

  place() {
    const anchor = this.anchor;
    this.anchor = null;
    const line = anchorLine(this.raw, anchor);
    if (!line) {
      notify(noHeading(anchor, this.file));
      return;
    }
    this.line = line;
    this.marked = true;
    this.revealing = true;
  }

  jump(anchor, cx) {
    if (this.raw == null) {
      this.anchor = anchor;
      return;
    }
    const line = anchorLine(this.raw, anchor);
    if (line) this.goTo(line, cx);
    else notify(noHeading(anchor, this.file));
  }

  goTo(line, cx) {
    this.line = line;
    this.marked = true;
    this.arrange();
    if (this.blocks) this.reveal(cx);
    else this.revealing = true;
    cx.notify();
  }

  reveal(cx) {
    const index = this.mark?.index;
    if (index == null) return;
    this.scroll.scroll_to_item(this.blocks.length - 1);
    cx.timer.after(REVEAL_MS, (cx) => {
      this.scroll.scroll_to_item(index);
      cx.notify();
    });
  }

  unmark(cx) {
    if (!this.marked) return;
    this.marked = false;
    cx.notify();
  }

  watch(dir, cx) {
    if (this.dir === dir) return;
    this.dir = dir;
    this.watching?.cancel();
    this.watching = null;
    const mine = ++this.watches;
    cx.spawn(async (cx) => {
      for (;;) {
        let changed;
        try {
          const watch = watchFolder(dir);
          this.watching = watch;
          changed = await watch;
        } catch {
          if (this.watches === mine) this.dir = null;
          return;
        }
        if (this.watches !== mine) return;
        const name = nameOf(this.file);
        if ((changed ?? []).some((path) => path === this.file || path === dir || nameOf(path) === name)) this.reload(cx);
      }
    });
  }

  follow(url, cx) {
    const target = linkTarget(this.file, url);
    if (target.kind === "web") exec("open", [target.url]).catch(() => {});
    else if (target.kind === "file") exec("open", [target.path]).catch(() => {});
    else if (target.kind === "anchor") this.jump(target.anchor, cx);
    else if (target.kind === "markdown" && target.anchor && target.path === this.file) this.jump(target.anchor, cx);
    else if (target.kind === "markdown") {
      this.history.push(this.file);
      this.show(target.path, cx, null, target.anchor ?? null);
    }
  }

  back(cx) {
    const previous = this.history.pop();
    if (previous) this.show(previous, cx);
  }

  render(cx) {
    if (this.picker) return this.picker.render(cx);
    const t = theme();
    const file = this.file;
    const head = h_flex()
      .id("md-head")
      .flex_none()
      .h(32)
      .pl(12)
      .pr(6)
      .gap(8)
      .items_center()
      .bg(t.chrome)
      .border_b_1()
      .border_color(t.border)
      .when(this.history.length > 0, (el) => el.child(button("md-back", { icon: "arrow-left", label: "Back", size: "sm", onClick: (cx) => this.back(cx) }, t)))
      .when(Boolean(file), (el) => el.child(image(fileIcon(file, { light: settings().dark === false })).size(ICON_SIZE.lg).flex_none()))
      .child(div().flex_none().text_size(12).font_semibold().text_color(t.foreground).child(file ? nameOf(file) : "Markdown"))
      .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_start().text_size(11).text_color(t.dim).child(file ? shortFolder(folderOf(file), home()) : ""))
      .when(Boolean(file), (el) =>
        el
          .child(button("md-editor", { label: EDITOR.name, icon: "external-link", size: "sm", onClick: () => exec(EDITOR.argv[0], [...EDITOR.argv.slice(1), file]).catch(() => {}) }, t))
          .child(
            iconButton(
              "md-reload",
              {
                icon: "rotate-cw",
                tooltip: "Reload",
                onClick: (cx) => {
                  this.reload(cx);
                  this.watch(folderOf(file), cx);
                },
              },
              t,
            ),
          ),
      );
    let note = null;
    if (!file) note = "No file to show";
    else if (this.missing) note = `${nameOf(file)} is gone`;
    else if (this.blocks == null) note = "Loading…";
    const body = note
      ? h_flex().flex_1().min_h(0).justify_center().child(div().h_full().w_full().max_w(READING.width).px(24).py(16).child(message(note, t)))
      : v_flex()
          .id("md-blocks")
          .flex_1()
          .min_h(0)
          .w_full()
          .items_center()
          .py(16)
          .text_size(READING.text)
          .overflow_y_scrollbar()
          .track_scroll(this.scroll)
          .on_mouse_down("left", (_event, cx) => this.unmark(cx))
          .children(
            this.blocks.map((block, index) =>
              div()
                .flex_none()
                .w_full()
                .max_w(READING.width)
                .px(24)
                .when(index > 0, (el) => el.pt(gapAbove(block)))
                .child(this.block(file, block, index, t)),
            ),
          );
    return v_flex().id("root").size_full().bg(t.background).text_color(t.foreground).child(head).child(body);
  }

  block(file, block, index, t) {
    const view = TextView.markdown(`md-${file}-${block.line}`, block.text)
      .w_full()
      .selectable(true)
      .on_link_click((url, cx) => this.follow(url, cx));
    return this.marked && this.mark?.index === index ? view.highlight_range(this.mark.start, this.mark.end, t.selection) : view;
  }
}
