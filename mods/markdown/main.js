import * as fs from "fs/promises";
import { View, div, image } from "gpui-kit";
import { Editor, EditorState, h_flex, ScrollHandle, TextView, v_flex } from "gpui-base";
import { appHome, checking, exec, home, nextCommand, notify, props, readTextFile, settings, shared, theme, watchFolder, window, writeTextFile } from "herdr";
import { fileIcon } from "../../kit/file-icons.js";
import { CODE_BLOCK, ICON_SIZE, button, codeBlock, codeSyntax, iconButton, noticeBar, segment, segmentGroup } from "../../kit/kit.js";
import { anchorIn, lineOf, machineOf, MARKDOWN, REQUEST } from "../../lib/open-markdown.js";
import { folderOf, nameOf, shortFolder } from "../../lib/paths.js";
import { doneFile, parseMarker, reviewsFolder, waitingOn } from "../../lib/review.js";
import { anchorLine, conflictNote, endingOf, linkTarget, markdownBlocks, noHeading, sameText, withEnding } from "./logic.js";
import { Picker } from "./picker.js";

const EDITOR = { name: "Open", argv: ["open"] };
const READING = { width: 760, text: 14 };
const REVEAL_MS = 40;
const GAP_ABOVE = { text: 10, code: 12, heading: [28, 30, 23, 20, 18, 17] };
const LIST_INDENT = 20;
const COPIED_MS = 1500;
const REMOTE_MS = 10000;
const MODES = [
  ["formatted", "Formatted"],
  ["source", "Source"],
];

const gapAbove = (block) => (block.code ? GAP_ABOVE.code : block.heading ? GAP_ABOVE.heading[block.heading - 1] : GAP_ABOVE.text);
const codeKey = (code) => `${code.language}\n${code.text}`;
const codeFont = () => settings()?.font_family ?? settings()?.font;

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
    this.mode = "formatted";
    this.codes = new Map();
    this.source = null;
    this.copied = null;
    this.copies = 0;
    this.conflict = null;
    this.saving = false;
    this.saveError = null;
    this.reviews = [];
    this.sent = new Set();
    this.closed = false;
    this.dir = null;
    this.watching = null;
    this.file = null;
    this.on = null;
    this.scroll = ScrollHandle.new();
    if (typeof file === "string" && file) this.show(file, cx, lineOf(start.line), anchorIn(start.anchor), machineOf(start.on));
    this.listen(cx);
    this.watchReviews(cx);
    if (!checking()) cx.timer.every(REMOTE_MS, (cx) => this.poll(cx));
  }

  here() {
    return this.on ? { file: this.file, on: this.on } : this.file;
  }

  poll(cx) {
    if (!this.on || !this.file || this.saving || window()?.active === false) return;
    this.reload(cx);
  }

  listen(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (typeof command !== "string") return;
        if (command === "save") {
          await this.save(cx);
          continue;
        }
        if (command !== "show") continue;
        const request = shared(REQUEST);
        if (!request?.file || request.at === this.taken) continue;
        this.taken = request.at;
        const line = lineOf(request.line);
        const anchor = anchorIn(request.anchor);
        const on = machineOf(request.on);
        if (request.file === this.file && on === this.on) {
          if (anchor || line) this.setMode("formatted", cx);
          if (anchor) this.jump(anchor, cx);
          else if (line) this.goTo(line, cx);
          continue;
        }
        if (!(await this.settle(cx))) continue;
        if (anchor || line) this.setMode("formatted", cx);
        if (this.file) this.history.push(this.here());
        this.show(request.file, cx, line, anchor, on);
      }
    });
  }

  show(file, cx, line = null, anchor = null, on = null) {
    this.file = file;
    this.on = on;
    this.raw = undefined;
    this.missing = false;
    this.conflict = null;
    this.saveError = null;
    this.anchor = anchor;
    this.line = line;
    this.arrange();
    this.dropSource();
    this.marked = Boolean(line);
    this.revealing = Boolean(line);
    this.reload(cx);
    this.watch(folderOf(file), cx);
    cx.notify();
  }

  reload(cx) {
    const { file, on } = this;
    if (!file) return;
    const ticket = ++this.reads;
    cx.spawn(async (cx) => {
      let text = null;
      try {
        text = on ? await readTextFile(file, { on }) : await readTextFile(file);
      } catch {}
      if (ticket !== this.reads || this.file !== file || this.on !== on || this.saving) return;
      if (text === this.raw) {
        if (this.conflict) {
          this.conflict = null;
          cx.notify();
        }
        return;
      }
      if (this.dirty()) {
        this.differs(text);
        cx.notify();
        return;
      }
      this.raw = text;
      this.missing = text == null;
      if (this.source && text != null) this.source.set_value(text);
      if (this.anchor && text != null) this.place();
      this.arrange();
      this.fillSource();
      if (this.revealing && this.blocks) {
        this.revealing = false;
        this.reveal(cx);
      }
      cx.notify();
    });
  }

  differs(text) {
    if (text != null && sameText(text, this.source.value())) {
      this.raw = text;
      this.conflict = null;
      this.missing = false;
      this.arrange();
      return;
    }
    this.conflict = { text };
  }

  dirty() {
    if (!this.source) return false;
    return this.raw == null || !sameText(this.source.value(), this.raw);
  }

  shownText() {
    return this.source && this.raw != null && this.dirty() ? this.source.value() : this.raw;
  }

  arrange() {
    const text = this.shownText();
    const laid = text == null ? null : markdownBlocks(text, this.line);
    this.blocks = laid?.blocks ?? null;
    this.mark = laid?.mark ?? null;
    this.fitCode();
  }

  fitCode() {
    const spare = this.codes;
    const kept = new Map();
    for (const block of this.blocks ?? []) {
      if (!block.code) continue;
      const key = codeKey(block.code);
      const state = spare.get(key)?.pop() ?? this.codeState(block.code);
      block.state = state;
      kept.set(key, [...(kept.get(key) ?? []), state]);
    }
    for (const left of spare.values()) for (const state of left) state.release();
    this.codes = kept;
  }

  codeState(code) {
    return EditorState.new({
      language: code.language,
      value: code.text,
      readonly: true,
      line_numbers: false,
      folding: false,
      soft_wrap: false,
      font_family: codeFont(),
      font_size: CODE_BLOCK.text,
      syntax: codeSyntax(theme()),
    });
  }

  fillSource() {
    if (this.raw != null && this.dirty()) return;
    if (this.mode !== "source" || this.raw == null) return this.dropSource();
    if (this.source) return;
    this.source = EditorState.new({
      language: "markdown",
      value: this.raw,
      ...(this.on ? { readonly: true } : {}),
      soft_wrap: true,
      font_family: codeFont(),
      font_size: CODE_BLOCK.text,
      syntax: codeSyntax(theme(), { markdown: true }),
    });
    this.source.on("change", (_event, cx) => cx.notify());
  }

  async save(cx, base = this.raw) {
    if (!this.source || this.saving || this.conflict || this.on) return false;
    if (base === this.raw && !this.dirty()) return true;
    const file = this.file;
    const text = withEnding(this.source.value(), endingOf(base ?? this.raw));
    this.saving = true;
    this.saveError = null;
    cx.notify();
    let saved = false;
    try {
      await writeTextFile(file, text, base ?? null);
      saved = true;
    } catch (error) {
      let now;
      try {
        now = await readTextFile(file);
      } catch {}
      if (now !== undefined && now !== base) this.conflict = { text: now };
      else this.saveError = `Could not save ${nameOf(file)}: ${error?.message ?? error}`;
    }
    this.saving = false;
    if (this.file === file) {
      if (saved) {
        this.raw = text;
        this.missing = false;
        this.arrange();
      }
      this.reload(cx);
    }
    cx.notify();
    return saved;
  }

  saveNow(cx) {
    cx.spawn(async (cx) => {
      await this.save(cx);
    });
  }

  async settle(cx) {
    return !this.dirty() || (await this.save(cx));
  }

  leave(cx, go) {
    if (!this.dirty()) return go(cx);
    cx.spawn(async (cx) => {
      if (await this.save(cx)) go(cx);
    });
  }

  keepMine(cx) {
    const conflict = this.conflict;
    if (!conflict) return;
    this.conflict = null;
    cx.spawn(async (cx) => {
      await this.save(cx, conflict.text);
    });
    cx.notify();
  }

  takeFile(cx) {
    const conflict = this.conflict;
    if (!conflict) return;
    this.conflict = null;
    this.raw = conflict.text;
    this.missing = conflict.text == null;
    if (conflict.text == null || this.mode !== "source") this.dropSource();
    else this.source.set_value(conflict.text);
    this.arrange();
    cx.notify();
  }

  watchReviews(cx) {
    const root = appHome();
    if (!root || checking()) return;
    this.reviewDir = reviewsFolder(root, MARKDOWN.name);
    cx.spawn(async (cx) => {
      try {
        await fs.mkdir(this.reviewDir, { recursive: true });
      } catch {}
      for (;;) {
        await this.readReviews(cx);
        if (this.closed) return;
        try {
          const watch = watchFolder(this.reviewDir);
          this.reviewWatch = watch;
          await watch;
        } catch {
          return;
        }
        if (this.closed) return;
      }
    });
  }

  async readReviews(cx) {
    const dir = this.reviewDir;
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {}
    const markers = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      let text = null;
      try {
        text = await readTextFile(`${dir}/${name}`);
      } catch {}
      const marker = text == null ? null : parseMarker(name, text);
      if (marker) markers.push(marker);
    }
    const before = JSON.stringify(this.reviews);
    this.reviews = markers;
    for (const id of this.sent) if (!markers.some((marker) => marker.id === id)) this.sent.delete(id);
    if (JSON.stringify(markers) !== before) cx.notify();
  }

  waiting() {
    return this.file && !this.on ? waitingOn(this.reviews, this.file, this.sent) : [];
  }

  done(cx) {
    const waiting = this.waiting();
    if (!waiting.length || this.saving) return;
    cx.spawn(async (cx) => {
      if (!(await this.settle(cx))) return;
      for (const review of waiting) {
        try {
          await writeTextFile(doneFile(this.reviewDir, review.id), `${JSON.stringify({ at: Date.now() })}\n`, null);
        } catch {}
        this.sent.add(review.id);
      }
      cx.notify();
    });
  }

  dropSource() {
    this.source?.release();
    this.source = null;
  }

  setMode(mode, cx) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.fillSource();
    this.arrange();
    cx.notify();
  }

  copy(block, cx) {
    cx.write_to_clipboard(block.code.text);
    const mine = ++this.copies;
    this.copied = block.line;
    cx.timer.after(COPIED_MS, (cx) => {
      if (this.copies !== mine) return;
      this.copied = null;
      cx.notify();
    });
    cx.notify();
  }

  async close() {
    if (this.picker) return;
    this.closed = true;
    this.watching?.cancel();
    this.reviewWatch?.cancel();
    this.watches += 1;
    for (const left of this.codes?.values() ?? []) for (const state of left) state.release();
    this.codes = new Map();
    const { file, raw } = this;
    const draft = raw != null && !this.conflict && !this.saving && this.dirty() ? withEnding(this.source.value(), endingOf(raw)) : null;
    this.dropSource();
    if (draft != null) await writeTextFile(file, draft, raw).catch(() => {});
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
    const line = anchorLine(this.shownText(), anchor);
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
    if (this.on) {
      this.watching?.cancel();
      this.watching = null;
      this.watches += 1;
      this.dir = null;
      return;
    }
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
    else if (target.kind === "file" && !this.on) exec("open", [target.path]).catch(() => {});
    else if (target.kind === "anchor") this.jump(target.anchor, cx);
    else if (target.kind === "markdown" && target.anchor && target.path === this.file) this.jump(target.anchor, cx);
    else if (target.kind === "markdown") {
      const on = this.on;
      this.leave(cx, (cx) => {
        this.history.push(this.here());
        this.show(target.path, cx, null, target.anchor ?? null, on);
      });
    }
  }

  back(cx) {
    const previous = this.history.at(-1);
    if (!previous) return;
    this.leave(cx, (cx) => {
      this.history.pop();
      if (typeof previous === "string") this.show(previous, cx);
      else this.show(previous.file, cx, null, null, previous.on);
    });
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
      .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_start().text_size(11).text_color(t.dim).child(!file ? "" : this.on ? `${this.on}:${folderOf(file)}` : shortFolder(folderOf(file), home())))
      .when(this.waiting().length > 0, (el) =>
        el.child(button("md-done", { label: "Done", icon: "check", variant: "primary", size: "sm", loading: this.saving, tooltip: "Hand your changes back to the agent waiting on this file", onClick: (cx) => this.done(cx) }, t)),
      )
      .when(Boolean(file) && !this.on && (this.mode === "source" || this.dirty()), (el) =>
        el.child(button("md-save", { label: "Save", size: "sm", disabled: !this.dirty() || Boolean(this.conflict), loading: this.saving, tooltip: "Save  ⌘S", onClick: (cx) => this.saveNow(cx) }, t)),
      )
      .when(Boolean(file), (el) =>
        el
          .child(
            segmentGroup(
              "md-mode",
              MODES.map(([mode, label]) => segment(`md-mode-${mode}`, { label, size: "sm", selected: this.mode === mode, onClick: (cx) => this.setMode(mode, cx) }, t)),
              t,
              { size: "sm" },
            ),
          )
          .when(!this.on, (row) => row.child(button("md-editor", { label: EDITOR.name, icon: "external-link", size: "sm", onClick: () => exec(EDITOR.argv[0], [...EDITOR.argv.slice(1), file]).catch(() => {}) }, t)))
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
    let body;
    if (note) body = h_flex().flex_1().min_h(0).justify_center().child(div().h_full().w_full().max_w(READING.width).px(24).py(16).child(message(note, t)));
    else if (this.mode === "source" && this.source) body = div().id("md-source").flex_1().min_h(0).w_full().pt(8).child(Editor.new(this.source).size_full());
    else
      body = v_flex()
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
                .when(Boolean(block.depth), (el) => el.pl(24 + block.depth * LIST_INDENT))
                .when(index > 0, (el) => el.pt(gapAbove(block)))
                .child(this.block(file, block, index, t)),
            ),
          );
    let bar = null;
    if (this.conflict) {
      bar = noticeBar(
        "md-conflict",
        {
          text: conflictNote(this.conflict),
          tone: "working",
          actions: [button("md-keep-mine", { label: "Keep mine", size: "sm", onClick: (cx) => this.keepMine(cx) }, t), button("md-take-file", { label: "Take the file's", size: "sm", onClick: (cx) => this.takeFile(cx) }, t)],
        },
        t,
      );
    } else if (this.saveError) bar = noticeBar("md-save-error", { text: this.saveError, tone: "blocked" }, t);
    return v_flex()
      .id("root")
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .child(head)
      .when(bar != null, (el) => el.child(bar))
      .child(body);
  }

  block(file, block, index, t) {
    const marked = this.marked && this.mark?.index === index;
    if (block.code) {
      return codeBlock(
        `md-code-${block.line}`,
        { label: block.code.label, lines: block.code.text.split("\n").length, body: Editor.new(block.state).size_full(), copied: this.copied === block.line, marked, onCopy: (cx) => this.copy(block, cx) },
        t,
      );
    }
    const view = TextView.markdown(`md-${file}-${block.line}`, block.text)
      .w_full()
      .selectable(true)
      .on_link_click((url, cx) => this.follow(url, cx));
    return marked ? view.highlight_range(this.mark.start, this.mark.end, t.selection) : view;
  }
}
