import { div } from "gpui-kit";
import { h_flex, InputState, ScrollHandle, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, focused, home, panes, pickFolder, readTextFile, run, setShared, shared, spaces, theme, window } from "herdr";
import { CONTROL, TEXT, heading, input, menuItem } from "../../kit/kit.js";
import { PLACES_KEY, readPlaces, setPlace } from "../../lib/checkouts.js";
import { isWinPath, shortFolder } from "../../lib/paths.js";
import { PS_PREFIX } from "../../lib/powershell.js";
import {
  EXISTING,
  EXISTING_PS,
  INDEX,
  INDEX_PS,
  LIST,
  LIST_PS,
  REPOS,
  REPOS_PS,
  browseRows,
  filterSections,
  foldersToAsk,
  indexFresh,
  intoFolder,
  newSpaceSections,
  parseFolders,
  parseRepos,
  readRecent,
  searchIndex,
  spaceSections,
  typedPath,
  upFolder,
} from "./logic.js";

const LIST_HEIGHT = 330;
const INDEX_TIMEOUT = 20000;
const CHOOSE = { choose: true };

const indexes = new Map();

export class Chooser {
  constructor(own, cx) {
    const all = spaces() ?? [];
    this.overlay = own.overlay ?? null;
    this.space = typeof own.space === "string" ? (all.find((space) => space.id === own.space) ?? null) : null;
    this.mode = this.space ? "space" : "new";
    this.machine = (this.space ?? all.find((space) => space.id === focused()?.space))?.machine ?? null;
    this.home = this.machine ? null : home();
    this.windows = !this.machine && !String(this.home ?? "").startsWith("/") && (window()?.platform === "windows" || isWinPath(this.home));
    this.repos = new Map();
    this.recent = [];
    this.listed = new Map();
    this.loaded = false;
    this.indexing = false;
    this.filter = "";
    this.at = 0;
    this.note = null;
    this.place = [];
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Type a path, or words to search" });
    this.input.on("change", (_event, cx) => this.typed(this.input.value(), cx));
    this.input.on("submit", (_event, cx) => this.choose(this.rows()[this.at] ?? null, cx));
    this.input.focus();
    if (checking()) return;
    this.load(cx);
  }

  sh(script, args = [], timeout) {
    return exec("sh", ["-c", script, "sh", ...args], { ...(this.machine ? { on: this.machine } : {}), ...(timeout ? { timeout } : {}) });
  }

  ask(posix, windows, args = [], timeout) {
    if (!this.windows) return this.sh(posix, args, timeout);
    return exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_PREFIX + windows], { ...(timeout ? { timeout } : {}) });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        if (this.machine) this.home = (await this.sh('printf %s "$HOME"')).stdout.trim() || "/";
        const asked = foldersToAsk(this.base());
        if (asked.length > 0) this.repos = parseRepos((await this.ask(REPOS, REPOS_PS(asked), asked)).stdout);
        if (!this.machine && this.mode === "new") {
          const recent = readRecent(await readTextFile(`${appHome()}/view.json`).catch(() => ""));
          if (recent.length > 0) this.recent = parseFolders((await this.ask(EXISTING, EXISTING_PS(recent), recent)).stdout);
        }
      } catch {}
      this.loaded = true;
      cx.notify();
      await this.readIndex(cx);
    });
  }

  async readIndex(cx) {
    const key = this.machine ?? "";
    if (indexFresh(indexes.get(key), Date.now())) return;
    this.indexing = true;
    cx.notify();
    try {
      const out = await this.ask(INDEX, INDEX_PS(this.home ?? ""), [], INDEX_TIMEOUT);
      indexes.set(key, { at: Date.now(), folders: parseFolders(out.stdout) });
    } catch {}
    this.indexing = false;
    cx.notify();
  }

  base() {
    const kept = readPlaces(shared(PLACES_KEY));
    const live = panes() ?? [];
    if (this.mode === "space") return spaceSections({ space: this.space, panes: live, places: kept, repos: this.repos, home: this.home });
    return newSpaceSections({ spaces: spaces() ?? [], panes: live, places: kept, machine: this.machine, focused: focused()?.space ?? null, repos: this.repos, recent: this.recent, home: this.home });
  }

  sections() {
    const typed = typedPath(this.filter, this.home);
    if (typed) return [{ title: shortFolder(typed.dir, this.home), rows: browseRows(typed, this.listed.get(typed.dir) ?? [], this.home), browsing: typed.dir }];
    const found = filterSections(this.base(), this.filter);
    if (!this.filter.trim()) return found;
    const shown = found.flatMap((one) => one.rows.map((row) => row.path));
    const searched = searchIndex(indexes.get(this.machine ?? "")?.folders ?? [], this.filter, this.home, { except: shown });
    return searched.length > 0 ? [...found, { title: "Folders", rows: searched }] : found;
  }

  rows() {
    const rows = this.sections().flatMap((one) => one.rows);
    return this.offersPicker(rows) ? [...rows, CHOOSE] : rows;
  }

  offersPicker(rows) {
    return !this.machine && (rows.length > 0 || !typedPath(this.filter, this.home));
  }

  typed(text, cx) {
    this.filter = text;
    this.at = 0;
    this.note = null;
    const typed = typedPath(text, this.home);
    if (typed && !this.listed.has(typed.dir)) {
      this.listed.set(typed.dir, null);
      cx.spawn(async (cx) => {
        const out = await this.ask(LIST, LIST_PS(typed.dir), [typed.dir]).catch(() => ({ stdout: "" }));
        this.listed.set(typed.dir, parseFolders(out.stdout));
        cx.notify();
      });
    }
    cx.notify();
  }

  setText(text, cx) {
    this.input.set_value(text);
    this.typed(text, cx);
  }

  enter(cx) {
    const row = this.rows()[this.at];
    if (row?.path) this.setText(intoFolder(row.path, this.home), cx);
  }

  leave(cx) {
    const up = upFolder(this.filter, this.home);
    if (up) this.setText(up, cx);
  }

  target() {
    const row = this.rows()[this.at];
    if (row?.path) return row.path;
    const typed = typedPath(this.filter, this.home);
    return typed ? typed.path.replace(/[\\/]+$/, "") || "/" : null;
  }

  choose(row, cx) {
    if (row?.choose) {
      cx.spawn(async (cx) => {
        const picked = await pickFolder({ prompt: this.mode === "new" ? "Folder for the new space" : `Folder for ${this.space.name}` }).catch(() => null);
        if (picked) await this.commit(picked, cx);
      });
      return;
    }
    const path = row?.path ?? this.target();
    if (path) cx.spawn(async (cx) => this.commit(path, cx));
  }

  async commit(path, cx) {
    const checked = /^[A-Za-z]:$/.test(path) ? `${path}\\` : path;
    const there = parseFolders((await this.ask(EXISTING, EXISTING_PS([checked]), [checked]).catch(() => ({ stdout: "" }))).stdout).includes(checked);
    if (!there) {
      this.note = `No folder at ${shortFolder(path, this.home)}`;
      cx.notify();
      return;
    }
    if (this.mode === "new") run("space.new", { folder: checked, machine: this.machine ?? "" });
    else setShared(PLACES_KEY, setPlace(shared(PLACES_KEY), this.space.id, checked));
    closeOverlay(this.overlay);
  }

  move(by, cx) {
    const count = this.rows().length;
    if (count === 0) return;
    this.at = (this.at + by + count) % count;
    this.scroll.scroll_to_item(this.place[this.at] ?? 0);
    cx.notify();
  }

  key(event, cx) {
    if (event.key === "escape") closeOverlay(this.overlay);
    else if (event.key === "down") this.move(1, cx);
    else if (event.key === "up") this.move(-1, cx);
    else if (event.key === "tab" && event.modifiers?.shift) this.leave(cx);
    else if (event.key === "tab") this.enter(cx);
  }

  title() {
    return this.mode === "new" ? "New space" : `Directory · ${this.space.name}`;
  }

  footer() {
    const path = this.target();
    if (this.note) return this.note;
    if (this.rows()[this.at]?.choose) return "Choose a folder in the system's picker";
    if (!path) return this.mode === "new" ? "Type where the space starts" : "Type where the space is";
    const where = shortFolder(path, this.home);
    return this.mode === "new" ? `Starts in ${where}` : `${this.space.name} will be in ${where}`;
  }

  message(text, t) {
    return div().px(8).py(10).text_size(TEXT.base).text_color(t.dim).child(text);
  }

  render() {
    const t = theme();
    const sections = this.sections();
    const rows = this.rows();
    if (this.at >= rows.length) this.at = Math.max(0, rows.length - 1);
    const children = [];
    this.place = [];
    let at = 0;
    for (const one of sections) {
      children.push(div().px(8).pt(children.length > 0 ? 8 : 4).pb(2).child(heading(one.title, t)));
      for (const row of one.rows) {
        const index = at++;
        this.place.push(children.length);
        children.push(
          menuItem(`places-row-${index}`, { icon: "folder", label: row.name, description: row.where, detail: row.tag ?? undefined, check: Boolean(row.now), selected: index === this.at, onClick: (cx) => this.choose(row, cx) }, t),
        );
      }
      if (one.browsing && this.listed.get(one.browsing) === null) children.push(this.message("Reading the folder…", t));
    }
    if (sections.length === 0) children.push(this.message(!this.loaded ? "Reading folders…" : this.filter.trim() ? (this.indexing ? "Indexing folders…" : "No folder matches.") : "No folder to suggest. Type a path.", t));
    else if (this.indexing && this.filter.trim() && !typedPath(this.filter, this.home)) children.push(this.message("Indexing folders…", t));
    if (this.offersPicker(sections.flatMap((one) => one.rows))) {
      const index = at;
      this.place.push(children.length);
      children.push(menuItem("places-choose", { icon: "folder-open", label: "Choose…", description: "The system's folder picker", selected: index === this.at, onClick: (cx) => this.choose(CHOOSE, cx) }, t));
    }
    return v_flex()
      .id("places")
      .w_full()
      .p(6)
      .gap(6)
      .bg(t.popover)
      .text_color(t.foreground)
      .on_key_down((event, cx) => this.key(event, cx))
      .child(div().px(8).pt(2).child(heading(this.title(), t, this.machine ?? undefined)))
      .child(input(this.input, t, { kind: "search" }))
      .child(v_flex().id("places-list").flex_none().h(LIST_HEIGHT).overflow_y_scrollbar().track_scroll(this.scroll).children(children))
      .child(
        h_flex()
          .flex_none()
          .h(CONTROL.small)
          .px(8)
          .gap(12)
          .items_center()
          .text_size(TEXT.sm)
          .text_color(this.note ? t.blocked : t.dim)
          .child(div().flex_1().min_w(0).truncate().child(this.footer()))
          .child(div().flex_none().text_color(t.dim).child("↵ choose · tab open · esc close")),
      );
  }
}
