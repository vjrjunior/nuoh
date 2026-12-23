import { View, div, image } from "gpui-kit";
import { Editor, EditorState, h_flex, InputState, ScrollHandle, v_flex } from "gpui-base";
import { checking, exec, focused, home, nextCommand, notify, openOverlay, panes, props, readTextFile, run, settings, shared, spaces, theme, watchFolder, window } from "herdr";
import { fileIcon } from "../../kit/file-icons.js";
import { BODY_RADIUS, CONTROL, ICON_SIZE, RADIUS, TEXT, button, icon, iconButton, input, paneBody, paneFilter, paneHeader, panePlace, paneTile, segment, segmentGroup } from "../../kit/kit.js";
import { openCanvas } from "../../lib/open-canvas.js";
import { openMarkdown } from "../../lib/open-markdown.js";
import { folderOf, nameOf, isWinPath } from "../../lib/paths.js";
import { editorName, movePath, openInEditor, openWithApp } from "./actions.js";
import {
  ALL_FILES,
  CHANGE_KEY,
  GIT_STATE,
  LIST,
  MATCHES,
  PER_FILE,
  REFRESH_MS,
  SEARCH,
  TOTAL,
  canDrop,
  changedRows,
  clampEntries,
  finished,
  hitRows,
  isIgnored,
  join,
  kindOfFile,
  languageOf,
  letterOf,
  lineRange,
  matches,
  movedPath,
  nextPoll,
  parseAllFiles,
  parseGitState,
  parseListing,
  parseSearch,
  placeKey,
  previewText,
  relativeTo,
  snippet,
  statusOf,
  treeRows,
  LIST_PS,
  GIT_STATE_PS,
  ALL_FILES_PS,
  SEARCH_PS,
} from "./logic.js";
import { FileMenu, itemsFor, MENU_WIDTH, menuHeight } from "./menu.js";
import { NameDialog } from "./name.js";

const INDENT = 14;
const CHANGED_KEY = "files.changed";
const MODE_KEY = "files.mode";
const SEARCH_MS = 250;
const LINE_FOCUS_MS = 60;
const GUTTER = 34;
const RIGHT_CLICK_MS = 600;
const IGNORED_OPACITY = 0.5;
const PAGE_ROWS = 10;
const DROP_ALPHA = "2E";
const TREE_KEYS = new Set(["up", "down", "pageup", "pagedown", "home", "end", "enter", "right", "left"]);

export function locate(now, list, active) {
  if (now && now.pane === null && now.terminal) {
    const cut = now.terminal.indexOf("/");
    return { cwd: now.cwd ?? null, machine: cut > 0 ? now.terminal.slice(0, cut) : null, pane: null };
  }
  let pane = now?.pane ? list.find((candidate) => candidate.pane === now.pane) : null;
  if (!pane?.cwd) pane = list.find((candidate) => candidate.tab === now?.tab && candidate.cwd) ?? pane;
  return { cwd: pane?.cwd ?? now?.cwd ?? active?.folder ?? null, machine: active?.machine ?? null, pane: pane?.pane ?? null };
}

function statusColor(kind, t) {
  return { added: t.ansi2, modified: t.ansi3, deleted: t.ansi1, conflict: t.ansi5 }[kind] ?? null;
}

function remembered() {
  try {
    return localStorage.getItem(CHANGED_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberedMode() {
  try {
    return localStorage.getItem(MODE_KEY) === "text" ? "text" : "names";
  } catch {
    return "names";
  }
}

export default class Files extends View {
  init(given, cx) {
    const start = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    if (start.role === "menu") {
      this.menu = new FileMenu(start, cx);
      return;
    }
    if (start.role === "name") {
      this.menu = new NameDialog(start, cx);
      return;
    }
    this.cwd = undefined;
    this.cwdOn = null;
    this.root = null;
    this.on = null;
    this.windows = false;
    this.place = placeKey(null, null);
    this.failed = false;
    this.pollAt = 0;
    this.windowActive = true;
    this.tops = new Map();
    this.saved = new Map();
    this.entries = new Map();
    this.open = new Set();
    this.git = null;
    this.all = null;
    this.limited = false;
    this.loading = false;
    this.reads = 0;
    this.watches = 0;
    this.watching = null;
    this.preview = null;
    this.selected = null;
    this.query = "";
    this.at = 0;
    this.typing = false;
    this.drag = null;
    this.target = null;
    this.reveal = null;
    this.changeAt = shared(CHANGE_KEY)?.at ?? null;
    this.changedOnly = remembered();
    this.mode = rememberedMode();
    this.hits = null;
    this.searching = false;
    this.searchAgain = false;
    this.typed = 0;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.treeScroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Filter files…" });
    this.input.on("change", (_event, cx) => this.filter(this.input.value(), cx));
    this.input.on("submit", (_event, cx) => {
      if (this.mode === "text") {
        const hit = this.hitLines()[this.at];
        if (hit) this.activate({ path: hit.path, name: nameOf(hit.path), dir: false, line: hit.line }, cx);
        return;
      }
      const path = this.found()[this.at];
      if (path) this.activate({ path, name: nameOf(path), dir: false }, cx);
    });
    this.input.on("focus", (_event, cx) => {
      this.typing = true;
      cx.notify();
    });
    this.input.on("blur", (_event, cx) => {
      this.typing = false;
      cx.notify();
    });
    if (checking()) return;
    cx.timer.every(REFRESH_MS, (cx) => this.tick(cx));
    cx.spawn(async (cx) => this.listen(cx));
  }

  async listen(cx) {
    for (;;) {
      const next = nextCommand();
      if (typeof next?.then !== "function") return;
      if ((await next) === "focus") this.takeKeys(cx);
    }
  }

  takeKeys(cx) {
    this.handle.focus();
    const rows = this.rows();
    if (this.query || this.preview || rows.length === 0 || rows.some((row) => row.path === this.selected)) return;
    this.pick(rows, 0, cx);
  }

  follow(cx) {
    const where = locate(focused(), panes(), spaces().find((space) => space.active));
    this.pane = where.pane;
    const on = where.machine ?? null;
    if (where.cwd === this.cwd && on === this.cwdOn) return;
    this.cwd = where.cwd;
    this.cwdOn = on;
    this.windows = !on && !String(where.cwd ?? "").startsWith("/") && (window()?.platform === "windows" || isWinPath(where.cwd));
    if (!where.cwd) return this.switchTo(null, on, cx);
    const asked = placeKey(on, where.cwd);
    const known = this.tops.get(asked);
    if (known !== undefined) return this.switchTo(known, on, cx);
    const cwd = where.cwd;
    cx.spawn(async (cx) => {
      const result = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
      const top = result?.code === 0 ? result.stdout.trim() || cwd : cwd;
      this.tops.set(asked, top);
      if (this.cwd !== cwd || this.cwdOn !== on) return;
      this.switchTo(top, on, cx);
      cx.notify();
    });
  }

  async sh(posix, windows, args = [], options = {}) {
    if (this.windows) {
      return exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", windows], options).catch(() => null);
    }
    return exec("sh", ["-c", posix, ...args], options).catch(() => null);
  }

  async ask(posix, windows, args = [], options = {}) {
    if (this.windows) {
      return exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", windows], options).catch(() => null);
    }
    return exec("sh", ["-c", posix, ...args], options).catch(() => null);
  }

  switchTo(root, on, cx) {
    const place = placeKey(on, root);
    if (place === this.place) return;
    if (this.root) this.saved.set(this.place, { open: this.open });
    this.closePreview();
    this.root = root;
    this.on = on;
    this.place = place;
    this.failed = false;
    this.pollAt = 0;
    this.endDrag(null);
    this.entries = new Map();
    this.open = new Set(this.saved.get(place)?.open ?? []);
    this.git = null;
    this.all = null;
    this.limited = false;
    this.selected = null;
    this.watch(root, cx);
    this.reload(cx);
    if (this.query) this.loadAll(cx);
    if (this.query.trim() && this.mode === "text") this.search(cx);
  }

  watch(root, cx) {
    this.watching?.cancel();
    this.watching = null;
    const mine = ++this.watches;
    if (!root || this.on) return;
    cx.spawn(async (cx) => {
      for (;;) {
        try {
          const watch = watchFolder(root);
          this.watching = watch;
          await watch;
        } catch {
          return;
        }
        if (this.watches !== mine) return;
        this.reload(cx);
      }
    });
  }

  tick(cx) {
    if (!this.on) return this.reload(cx);
    if (window()?.active === false || Date.now() < this.pollAt) return;
    this.reload(cx);
  }

  reload(cx) {
    const { root, on } = this;
    if (!root) return;
    const ticket = ++this.reads;
    const started = Date.now();
    this.loading = true;
    cx.spawn(async (cx) => {
      const entries = new Map();
      let limited = false;
      let used = 0;
      for (const folder of ["", ...[...this.open].sort()]) {
        if (folder && !entries.has(folderOf(folder))) continue;
        const listed = await this.list(root, folder, on);
        if (ticket !== this.reads) return;
        if (!listed) continue;
        const { kept, limited: cut } = clampEntries(listed, used);
        used += kept.length;
        limited ||= cut;
        entries.set(folder, kept);
      }
      const state = await this.sh(GIT_STATE, GIT_STATE_PS(), [], { cwd: root, on }).catch(() => null);
      if (ticket !== this.reads) return;
      this.entries = entries;
      this.limited = limited;
      this.failed = !entries.has("");
      this.git = state?.code === 0 && finished(state.stdout) ? parseGitState(state.stdout) : null;
      if (this.git && this.git.top !== root) this.git = null;
      this.loading = false;
      if (on) this.pollAt = nextPoll(Date.now(), Date.now() - started);
      this.showMade();
      cx.notify();
    });
  }

  async list(root, folder, on = this.on) {
    const result = await this.sh(LIST, LIST_PS(join(root, folder)), ["sh", join(root, folder)], { on });
    return result?.code === 0 ? parseListing(result.stdout) : null;
  }

  loadAll(cx) {
    const { root, on, place } = this;
    if (!root || this.all) return;
    this.all = { place, files: null };
    cx.spawn(async (cx) => {
      const result = await this.sh(ALL_FILES, ALL_FILES_PS(), [], { cwd: root, on });
      if (this.place !== place) return;
      this.all = { place, files: result?.code === 0 ? parseAllFiles(result.stdout).files : [] };
      cx.notify();
    });
  }

  filter(text, cx) {
    this.query = text;
    this.at = 0;
    if (text.trim() && this.mode === "text") this.queueSearch(cx);
    else if (text.trim()) this.loadAll(cx);
    cx.notify();
  }

  found() {
    return this.all?.files ? matches(this.all.files, this.query) : [];
  }

  setMode(mode, cx) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.at = 0;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {}
    if (this.query.trim()) this.filter(this.query, cx);
    this.input.focus();
    cx.notify();
  }

  queueSearch(cx) {
    const ticket = ++this.typed;
    cx.timer.after(SEARCH_MS, (cx) => {
      if (ticket === this.typed) this.search(cx);
    });
  }

  search(cx) {
    const { root, on, place } = this;
    const query = this.query.trim();
    if (!root || !query || this.mode !== "text") return;
    if (this.hits?.place === place && this.hits.query === query) return;
    if (this.searching) {
      this.searchAgain = true;
      return;
    }
    this.searching = true;
    cx.spawn(async (cx) => {
      const result = await this.sh(SEARCH, SEARCH_PS(query), ["sh", query], { cwd: root, on });
      this.searching = false;
      const found = result?.code === 0 ? parseSearch(result.stdout) : null;
      if (this.place === place) this.hits = { place, query, lines: found?.lines ?? [] };
      if (this.searchAgain) {
        this.searchAgain = false;
        this.search(cx);
      }
      cx.notify();
    });
  }

  shownHits() {
    const query = this.query.trim();
    return this.hits?.place === this.place && this.hits.query === query ? this.hits.lines : null;
  }

  hitLines() {
    return hitRows(this.shownHits() ?? []).filter((row) => row.kind === "line");
  }

  toggle(path, cx) {
    if (this.open.has(path)) {
      for (const folder of [...this.open]) if (folder === path || folder.startsWith(`${path}/`)) this.open.delete(folder);
      cx.notify();
      return;
    }
    this.open.add(path);
    if (this.entries.has(path)) return cx.notify();
    const { root, on, place } = this;
    cx.spawn(async (cx) => {
      const listed = await this.list(root, path, on);
      if (this.place !== place || !this.open.has(path)) return;
      const used = [...this.entries.values()].reduce((total, list) => total + list.length, 0);
      const { kept, limited } = clampEntries(listed ?? [], used);
      this.entries.set(path, kept);
      this.limited ||= limited;
      cx.notify();
    });
  }

  activate(row, cx) {
    this.selected = row.path;
    if (row.dir) return this.toggle(row.path, cx);
    const path = join(this.root, row.path);
    const kind = kindOfFile(row.name);
    if (kind === "markdown") openMarkdown(path, { pane: this.pane, ...(row.line ? { line: row.line } : {}), ...(this.on ? { on: this.on } : {}) });
    else if (this.on) this.show(row.path, cx, row.line ?? null);
    else if (kind === "canvas") openCanvas(path);
    else if (kind === "image" || kind === "document") openWithApp(path);
    else this.show(row.path, cx, row.line ?? null);
    cx.notify();
  }

  goToLine(preview, line, cx) {
    const state = preview.state;
    state.set_selected_range(lineRange(state.value(), line));
    state.focus();
    cx.timer.after(LINE_FOCUS_MS, () => {
      if (this.preview === preview && preview.state === state) state.focus();
    });
  }

  show(relative, cx, line = null) {
    this.closePreview();
    const { root, on } = this;
    const preview = { path: relative, state: null, note: null };
    this.preview = preview;
    cx.spawn(async (cx) => {
      let text = null;
      try {
        text = await readTextFile(join(root, relative), { on });
      } catch {
        preview.note = "Cannot preview this file";
      }
      if (this.preview !== preview) return;
      if (text === null && !preview.note) preview.note = "This file is gone";
      else if (text !== null) {
        const value = previewText(text);
        if (value === null) preview.note = "Binary file · no text preview";
        else {
          const t = theme();
          preview.state = EditorState.new({
            language: languageOf(nameOf(relative)),
            readonly: true,
            value,
            font_family: settings().font_family,
            font_size: TEXT.base,
            syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 },
          });
          if (line) this.goToLine(preview, line, cx);
        }
      }
      cx.notify();
    });
  }

  closePreview() {
    this.preview?.state?.release();
    this.preview = null;
  }

  rightPress(row, cx) {
    cx.stop_propagation();
    this.rightAt = Date.now();
    this.menuFor(row);
  }

  leftClick(row, cx) {
    const right = Date.now() - (this.rightAt ?? 0) < RIGHT_CLICK_MS;
    this.rightAt = 0;
    if (!right) this.activate(row, cx);
  }

  menuFor(row) {
    const path = join(this.root, row.path);
    const count = itemsFor(path, row.dir, false, Boolean(this.on)).length;
    openOverlay({ mod: "files", kind: "popup", width: MENU_WIDTH, height: menuHeight(count), props: { role: "menu", path, relative: row.path, dir: row.dir, open: Boolean(row.open), pane: this.pane, root: this.root, ...this.onProp() } });
  }

  rootMenu() {
    if (!this.root) return;
    const count = itemsFor(this.root, true, true, Boolean(this.on)).length;
    openOverlay({ mod: "files", kind: "popup", width: MENU_WIDTH, height: menuHeight(count), props: { role: "menu", path: this.root, relative: "", dir: true, open: true, pane: this.pane, root: this.root, isRoot: true, ...this.onProp() } });
  }

  onProp() {
    return this.on ? { on: this.on } : {};
  }

  catchUp(cx) {
    const active = window()?.active !== false;
    const back = active && this.windowActive === false;
    this.windowActive = active;
    if (back && this.on) this.reload(cx);
  }

  takeChange(cx) {
    const change = shared(CHANGE_KEY);
    if (!change || change.at === this.changeAt) return;
    this.changeAt = change.at;
    this.applyChange(change, cx);
  }

  applyChange({ root, from, to }, cx) {
    if (!this.root || this.on || root !== this.root) return;
    const was = relativeTo(root, from);
    const now = relativeTo(root, to);
    if (was != null) {
      this.open = new Set([...this.open].map((path) => movedPath(path, was, now)).filter((path) => path != null));
      if (this.preview && movedPath(this.preview.path, was, now) !== this.preview.path) this.closePreview();
      if (this.selected != null) this.selected = movedPath(this.selected, was, now);
    }
    if (now != null) {
      for (let folder = folderOf(now); folder; folder = folderOf(folder)) this.open.add(folder);
      this.selected = now;
      this.reveal = now;
    }
    this.all = null;
    if (this.query.trim()) this.loadAll(cx);
    this.reload(cx);
  }

  showMade() {
    if (this.reveal == null) return;
    const at = this.rows().findIndex((row) => row.path === this.reveal);
    this.reveal = null;
    if (at !== -1) this.treeScroll.scroll_to_item(at);
  }

  pressRow(row) {
    if (this.on) return;
    this.drag = { path: row.path };
    this.target = null;
  }

  overRow(folder, event, cx) {
    if (!this.drag) return;
    if (event?.pressed_button !== "left") return this.endDrag(cx);
    const target = canDrop(this.drag.path, folder) ? folder : null;
    if (target === this.target) return;
    this.target = target;
    cx.notify();
  }

  dropOn(folder, cx) {
    const from = this.drag?.path ?? null;
    const aimed = folder != null && this.target === folder && canDrop(from, folder);
    this.endDrag(cx);
    if (aimed) this.moveInto(from, folder, cx);
  }

  endDrag(cx) {
    if (!this.drag && this.target == null) return;
    this.drag = null;
    this.target = null;
    cx?.notify();
  }

  moveInto(from, folder, cx) {
    const root = this.root;
    const name = nameOf(from);
    const source = join(root, from);
    const target = join(join(root, folder), name);
    cx.spawn(async (cx) => {
      const moved = await movePath(source, target);
      if (moved.taken) notify({ title: `Can't move "${name}"`, body: `"${name}" is already in ${folder || nameOf(root)}`, level: "warning" });
      else if (!moved.ok) notify({ title: `Couldn't move "${name}"`, body: folder || nameOf(root), level: "error" });
      else this.applyChange({ root, from: source, to: target }, cx);
      cx.notify();
    });
  }

  setChangedOnly(on, cx) {
    this.changedOnly = on;
    try {
      localStorage.setItem(CHANGED_KEY, on ? "1" : "0");
    } catch {}
    cx.notify();
  }

  move(by, cx) {
    if (this.mode === "text") {
      const rows = hitRows(this.shownHits() ?? []);
      const count = rows.filter((row) => row.kind === "line").length;
      if (count === 0) return;
      this.at = (this.at + by + count) % count;
      this.scroll.scroll_to_item(rows.findIndex((row) => row.kind === "line" && row.index === this.at));
      return cx.notify();
    }
    const count = this.found().length;
    if (count === 0) return;
    this.at = (this.at + by + count) % count;
    this.scroll.scroll_to_item(this.at);
    cx.notify();
  }

  clearFilter(cx) {
    this.input.set_value("");
    this.filter("", cx);
  }

  rows() {
    return this.changedOnly ? changedRows(this.git) : treeRows(this.entries, this.open).rows;
  }

  pick(rows, index, cx) {
    const at = Math.max(0, Math.min(rows.length - 1, index));
    this.selected = rows[at].path;
    this.treeScroll.scroll_to_item(at);
    cx.notify();
  }

  filterKey(event, cx) {
    if (event.key === "escape") {
      this.clearFilter(cx);
      this.handle.focus();
    } else if (event.key === "down") this.move(1, cx);
    else if (event.key === "up") this.move(-1, cx);
  }

  treeKey(event, cx) {
    const mods = event.modifiers ?? {};
    if (mods.platform || mods.control || mods.alt) return;
    if (this.typing) {
      if (event.key === "escape") this.handle.focus();
      return;
    }
    if (this.preview || !this.root) return;
    if (typeof this.handle.is_focused === "function" && !this.handle.is_focused()) return;
    if (this.treeMove(event.key, cx)) cx.stop_propagation();
  }

  treeMove(key, cx) {
    if (key === "/") {
      this.input.focus();
      return true;
    }
    if (!TREE_KEYS.has(key)) return false;
    const rows = this.rows();
    if (rows.length === 0) return true;
    const at = rows.findIndex((row) => row.path === this.selected);
    const row = rows[at];
    const step = { down: 1, up: -1, pagedown: PAGE_ROWS, pageup: -PAGE_ROWS }[key];
    if (step) this.pick(rows, at === -1 ? 0 : at + step, cx);
    else if (key === "home") this.pick(rows, 0, cx);
    else if (key === "end") this.pick(rows, rows.length - 1, cx);
    else if (!row) return true;
    else if (key === "enter") this.activate(row, cx);
    else if (key === "right") this.openOrEnter(rows, at, cx);
    else this.closeOrLeave(rows, at, cx);
    return true;
  }

  openOrEnter(rows, at, cx) {
    const row = rows[at];
    if (!row.dir) return;
    if (!row.open) this.toggle(row.path, cx);
    else if (rows[at + 1]?.depth > row.depth) this.pick(rows, at + 1, cx);
  }

  closeOrLeave(rows, at, cx) {
    const row = rows[at];
    if (row.dir && row.open && !this.changedOnly) return this.toggle(row.path, cx);
    const parent = rows.findIndex((one) => one.path === folderOf(row.path));
    if (parent !== -1) this.pick(rows, parent, cx);
  }

  render(cx) {
    if (this.menu) return this.menu.render(cx);
    this.follow(cx);
    this.takeChange(cx);
    this.catchUp(cx);
    const t = theme();
    this.light = settings().dark === false;
    return v_flex()
      .id("files")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .rounded(BODY_RADIUS)
      .text_color(t.foreground)
      .text_size(TEXT.lg)
      .track_focus(this.handle)
      .on_key_down((event, cx) => (this.query ? this.filterKey(event, cx) : this.treeKey(event, cx)))
      .on_mouse_up("left", (_event, cx) => this.endDrag(cx))
      .on_mouse_down_out((_event, cx) => this.endDrag(cx))
      .child(this.header(t))
      .when(!this.preview && Boolean(this.root), (el) =>
        el.child(
          paneFilter(
            "files-filter",
            [
              div().flex_1().min_w(0).child(input(this.input, t, { kind: "search", height: CONTROL.large, focused: this.typing })),
              segmentGroup(
                "files-mode",
                [
                  segment("files-mode-names", { label: "Names", tooltip: "Find files by name", selected: this.mode === "names", onClick: (cx) => this.setMode("names", cx) }, t),
                  segment("files-mode-text", { label: "Text", tooltip: "Find text inside files", selected: this.mode === "text", onClick: (cx) => this.setMode("text", cx) }, t),
                ],
                t,
              ),
            ],
            t,
          ),
        ),
      )
      .child(paneBody(t).child(this.body(t)));
  }

  hidePanel() {
    run("layout.hide", { id: "panel" });
  }

  branch() {
    return panes().find((pane) => pane.pane === this.pane)?.branch ?? null;
  }

  header(t) {
    const close = iconButton("files-close", { icon: "x", tooltip: "Close", stop: true, onClick: () => this.hidePanel() }, t);
    if (this.preview) {
      const path = join(this.root, this.preview.path);
      const editor = editorName();
      return paneHeader(
        "files-head",
        {
          tile: paneTile(this.fileImage(this.preview.path), t),
          title: nameOf(path),
          place: folderOf(this.preview.path) || "",
          actions: [
            iconButton("files-back", { icon: "arrow-left", tooltip: "Back to files", onClick: (cx) => this.back(cx) }, t),
            ...(this.on ? [] : [button("files-editor", { label: editor ?? "Open", icon: "external-link", size: "sm", onClick: () => openInEditor(path) }, t)]),
            close,
          ],
        },
        t,
      );
    }
    const place = !this.root ? "" : this.on ? `${this.on}:${panePlace(this.root, this.branch(), null)}` : panePlace(this.root, this.branch(), home());
    const actions = !this.root
      ? [close]
      : [
          iconButton(
            "files-changed",
            { icon: "git-compare", tooltip: this.changedOnly ? "Show all files" : "Show changed files only", color: this.changedOnly ? t.accent : t.muted, selected: this.changedOnly, onClick: (cx) => this.setChangedOnly(!this.changedOnly, cx) },
            t,
          ),
          iconButton(
            "files-collapse",
            {
              icon: "chevrons-down-up",
              tooltip: "Collapse all",
              onClick: (cx) => {
                this.open = new Set();
                cx.notify();
              },
            },
            t,
          ),
          close,
        ];
    return paneHeader("files-head", { icon: "file-text", title: "Files", place, actions }, t)
      .when(this.target === "", (el) => el.bg(t.accent + DROP_ALPHA).rounded_t(BODY_RADIUS))
      .on_mouse_move((event, cx) => this.overRow("", event, cx))
      .on_mouse_up("left", (_event, cx) => this.dropOn("", cx));
  }

  dragged(path) {
    return this.on ? [[path], { on: this.on }] : [[path]];
  }

  fileImage(path, { dir = false, open = false } = {}) {
    return image(fileIcon(path, { dir, open, light: this.light })).size(ICON_SIZE.lg).flex_none();
  }

  back(cx) {
    this.closePreview();
    cx.notify();
  }

  message(text, t) {
    return div().p(12).text_size(TEXT.base).text_color(t.dim).child(text);
  }

  body(t) {
    if (this.cwd === null) return this.message("No folder", t);
    if (!this.root) return this.message("Loading files…", t);
    if (this.preview) {
      if (this.preview.state) return Editor.new(this.preview.state).flex_1().min_h(0);
      return v_flex()
        .p(12)
        .gap(10)
        .items_start()
        .child(div().text_size(TEXT.base).text_color(t.dim).child(this.preview.note ?? "Loading file…"))
        .when(Boolean(this.preview.note) && !this.on, (el) =>
          el.child(button("files-default-app", { label: "Open with default app", icon: "external-link", size: "sm", onClick: () => openWithApp(join(this.root, this.preview.path)) }, t)),
        );
    }
    if (this.query.trim()) return this.mode === "text" ? this.textResults(t) : this.results(t);
    const rows = this.rows();
    const list = v_flex()
      .id("files-tree")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .track_scroll(this.treeScroll)
      .py(4)
      .on_mouse_down("right", () => this.rootMenu())
      .children(rows.map((row) => this.row(row, t)));
    if (rows.length === 0 && this.failed && !this.loading && !this.changedOnly) return list.child(this.message(this.on ? `Can't read this folder on ${this.on}` : "Can't read this folder", t));
    if (rows.length === 0) return list.child(this.message(this.changedOnly ? (this.git ? "No changes" : "Not a git repository") : this.loading ? "Loading files…" : "No files", t));
    if (this.limited && !this.changedOnly) list.child(div().px(12).py(8).text_size(TEXT.sm).text_color(t.dim).child(`Showing the first ${TOTAL.toLocaleString()} files`));
    return list;
  }

  row(row, t) {
    const path = join(this.root, row.path);
    const kind = statusOf(row.path, row.dir, this.git);
    const ignored = !kind && isIgnored(row.path, this.git);
    const color = statusColor(kind, t) ?? (ignored ? t.dim : t.foreground);
    const letter = row.dir ? "" : letterOf(kind);
    return h_flex()
      .id(`file-${row.path}`)
      .h(CONTROL.regular)
      .flex_none()
      .mx(4)
      .pl(6 + row.depth * INDENT)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(RADIUS.control)
      .cursor_pointer()
      .when(this.selected === row.path, (el) => el.bg(t.selected))
      .when(this.target === row.path, (el) => el.bg(t.accent + DROP_ALPHA))
      .when(this.target !== row.path, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_event, cx) => this.leftClick(row, cx))
      .on_mouse_down("right", (_event, cx) => this.rightPress(row, cx))
      .on_mouse_down("left", () => this.pressRow(row))
      .on_mouse_move((event, cx) => this.overRow(row.dir ? row.path : null, event, cx))
      .on_mouse_up("left", (_event, cx) => this.dropOn(row.dir ? row.path : null, cx))
      .drag_paths(...this.dragged(path))
      .child(row.dir ? icon(row.open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.md, color: t.dim }) : div().w(ICON_SIZE.md).flex_none())
      .child(this.fileImage(row.path, row).when(ignored, (el) => el.opacity(IGNORED_OPACITY)))
      .child(div().flex_1().min_w(0).truncate().text_color(color).child(row.name))
      .when(Boolean(letter), (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(color).child(letter)));
  }

  textResults(t) {
    const lines = this.shownHits();
    if (!lines) return this.message("Searching…", t);
    if (lines.length === 0) return this.message("No lines match", t);
    const rows = hitRows(lines);
    const count = rows.length - new Set(lines.map((hit) => hit.path)).size;
    if (this.at >= count) this.at = 0;
    const query = this.query.trim();
    return v_flex()
      .id("files-hits")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      .py(4)
      .children(rows.map((row) => (row.kind === "file" ? this.hitFile(row, t) : this.hitLine(row, query, t))))
      .when(lines.length >= MATCHES, (el) => el.child(div().px(12).py(8).text_size(TEXT.sm).text_color(t.dim).child(`Showing the first ${MATCHES} lines`)));
  }

  hitFile(row, t) {
    const name = nameOf(row.path);
    const kind = statusOf(row.path, false, this.git);
    const target = { path: row.path, name, dir: false };
    return h_flex()
      .id(`hit-file-${row.path}`)
      .h(CONTROL.row)
      .flex_none()
      .mx(4)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(RADIUS.control)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_event, cx) => this.leftClick(target, cx))
      .on_mouse_down("right", (_event, cx) => this.rightPress(target, cx))
      .drag_paths(...this.dragged(join(this.root, row.path)))
      .child(this.fileImage(row.path))
      .child(div().flex_none().max_w(180).truncate().text_color(statusColor(kind, t) ?? t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.sm).text_color(t.dim).child(folderOf(row.path) || ""))
      .child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(row.count >= PER_FILE ? `${row.count}+` : String(row.count)));
  }

  hitLine(row, query, t) {
    const { before, match, after } = snippet(row.text, query);
    const target = { path: row.path, name: nameOf(row.path), dir: false, line: row.line };
    return h_flex()
      .id(`hit-${row.path}:${row.line}`)
      .h(CONTROL.regular)
      .flex_none()
      .mx(4)
      .pr(8)
      .gap(8)
      .items_center()
      .overflow_hidden()
      .rounded(RADIUS.control)
      .cursor_pointer()
      .text_size(TEXT.base)
      .when(row.index === this.at, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_event, cx) => this.leftClick(target, cx))
      .on_mouse_down("right", (_event, cx) => this.rightPress(target, cx))
      .child(h_flex().w(GUTTER).flex_none().justify_end().text_size(TEXT.sm).text_color(t.dim).child(String(row.line)))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .overflow_hidden()
          .text_color(t.muted)
          .when(Boolean(before), (el) => el.child(div().flex_none().child(before)))
          .when(Boolean(match), (el) => el.child(div().flex_none().font_semibold().text_color(t.accent).child(match)))
          .when(Boolean(after), (el) => el.child(div().flex_1().min_w(0).truncate().child(after))),
      );
  }

  results(t) {
    if (!this.all?.files) return this.message("Searching…", t);
    const found = this.found();
    if (found.length === 0) return this.message("No file names match", t);
    if (this.at >= found.length) this.at = 0;
    return v_flex()
      .id("files-results")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      .py(4)
      .children(
        found.map((relative, index) => {
          const name = nameOf(relative);
          const path = join(this.root, relative);
          const kind = statusOf(relative, false, this.git);
          return h_flex()
            .id(`match-${relative}`)
            .h(CONTROL.row)
            .flex_none()
            .mx(4)
            .px(8)
            .gap(8)
            .items_center()
            .rounded(RADIUS.control)
            .cursor_pointer()
            .when(index === this.at, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click((_event, cx) => this.leftClick({ path: relative, name, dir: false }, cx))
            .on_mouse_down("right", (_event, cx) => this.rightPress({ path: relative, name, dir: false }, cx))
            .drag_paths(...this.dragged(path))
            .child(this.fileImage(relative))
            .child(div().flex_none().max_w(180).truncate().text_color(statusColor(kind, t) ?? t.foreground).child(name))
            .child(div().flex_1().min_w(0).truncate().text_size(TEXT.sm).text_color(t.dim).child(folderOf(relative) || ""));
        }),
      );
  }
}
