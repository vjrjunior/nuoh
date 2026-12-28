import { View, div } from "gpui-kit";
import { h_flex, InputState, ScrollHandle, TextareaState, v_flex } from "gpui-base";
import { agents, checking, exec, focused, home, nextCommand, notify, openOverlay, panes, props, readTextFile, run, setShared, settings, shared, spaces, theme, watchFolder, window } from "herdr";
import { BODY_RADIUS, ICON_SIZE, TEXT, button, chip, chipButton, heading, icon, iconButton, input, paneBody, paneFilter, paneHeader, panePlace, segment, segmentGroup, textareaField } from "../../kit/kit.js";
import { agentTitle } from "../../lib/agent-title.js";
import { locate, placeKey } from "../../lib/find-files.js";
import { openFile } from "../../lib/open-file.js";
import { folderOf, join, nameOf } from "../../lib/paths.js";
import { branchName, chooseBase } from "../../lib/repo-base.js";
import { agentsAt, pickAgent, sendTo } from "../../lib/send-to-agent.js";
import { AGENT_MENU, AgentMenu } from "./agent-menu.js";
import { PullChecks } from "./pull-checks.js";
import { countsOf, GAP_STEP, gapBefore, hunkPatch, parsePatch } from "./diff.js";
import { DiffView } from "./diff-view.js";
import { MOST_FILES, repository, signatureOf } from "./git.js";
import { AGENT_KEY, commitLabel, fileKey, groupsOf, isMarked, isViewed, nextWait, reviewIn, sameFile, stepFile, STORE_KEY, storeKey, toggleViewed, totals, withReview } from "./logic.js";
import { findNote, findOld, linesLabel, messageOf, numbered } from "./notes.js";
import { CHANGES, openReview, REVIEW, reviewFocused, reviewTab } from "./open.js";
import { Waits } from "./waits.js";

const TICK_MS = 1000;
const POLL_MS = 10000;
const SLOW_MS = 500;
const FILE_ROW = 28;
const GROUP_ROW = 24;
const LIST_SHARE = 0.35;
const LIST_LEAST = 90;
const MODE_KEY = "changes.mode";
const LIST_WIDTH = 260;
const SPLIT_LEAST = 900;
const SPLIT_KEY = "changes.split";
const LETTER = { A: "ansi2", M: "ansi3", D: "ansi1", U: "ansi5" };

function remembered(key, usual) {
  try {
    return localStorage.getItem(key) ?? usual;
  } catch {
    return usual;
  }
}

function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export default class Changes extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    if (own.role === AGENT_MENU.role) {
      this.menu = new AgentMenu(own);
      return;
    }
    this.worker = own.role === "worker";
    if (this.worker) {
      this.opening = false;
      if (checking()) return;
      cx.spawn((cx) => this.listen(cx));
      this.waits = new Waits();
      this.asked = new Set();
      cx.spawn(() => this.waits.watch(() => this.answerAsks()));
      return;
    }
    this.wide = own.role === REVIEW;
    this.wantSplit = remembered(SPLIT_KEY, "split") === "split";
    this.width = 0;
    this.listShown = true;
    this.cwd = undefined;
    this.cwdOn = null;
    this.place = null;
    this.tops = new Map();
    this.mode = remembered(MODE_KEY, "uncommitted");
    this.busy = false;
    this.typing = null;
    this.height = 0;
    this.watching = null;
    this.watches = 0;
    this.handle = cx.focus_handle();
    this.listScroll = ScrollHandle.new();
    this.diff = new DiffView("changes-diff", { onHunk: (index, cx) => this.moveHunk(index, cx), onGap: (row, cx) => this.openGap(row, cx), onLines: (span, cx) => this.compose(span, cx), onNote: (note, cx) => this.compose(note, cx, note), onDelete: (note, cx) => this.deleteNote(note, cx) });
    this.area = TextareaState.new({ placeholder: "What should change here?", rows: 3 });
    this.area.on("change", (_event, cx) => cx.notify());
    this.area.on("submit", (event, cx) => event?.secondary && this.saveNote(cx));
    this.area.on("focus", (_event, cx) => this.setTyping("note", true, cx));
    this.area.on("blur", (_event, cx) => this.setTyping("note", false, cx));
    this.drafts = new Map();
    this.checks = new PullChecks(this);
    this.sending = false;
    this.message = InputState.new({ placeholder: "Commit message" });
    this.message.on("change", (_event, cx) => cx.notify());
    this.message.on("submit", (_event, cx) => this.commit(cx));
    this.message.on("focus", (_event, cx) => this.setTyping("message", true, cx));
    this.message.on("blur", (_event, cx) => this.setTyping("message", false, cx));
    this.reset(null, null);
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn((cx) => this.listen(cx));
    if (!this.wide) return;
    this.cwd = own.root;
    if (!own.on) {
      this.waits = new Waits();
      cx.spawn((cx) => this.waits.watch(() => cx.notify()));
    }
    this.visit(own.root, own.on ?? null, cx);
    this.handle.focus();
  }

  async listen(cx) {
    for (;;) {
      const command = await nextCommand();
      if (typeof command !== "string") return;
      if (this.worker && command === "review") await this.openFocused();
      else if (!this.worker && command === "focus") {
        this.handle.focus();
        cx.notify();
      }
    }
  }

  async answerAsks() {
    for (const marker of this.waits.markers) {
      if (this.asked.has(marker.id)) continue;
      this.asked.add(marker.id);
      if (await this.waits.alive(marker)) await openReview({ root: marker.file, asked: marker.tab });
    }
    for (const id of this.asked) if (!this.waits.markers.some((marker) => marker.id === id)) this.asked.delete(id);
  }

  async openFocused() {
    if (this.opening) return;
    this.opening = true;
    await reviewFocused().catch(() => {});
    this.opening = false;
  }

  reset(root, on) {
    this.root = root;
    this.on = on;
    this.place = placeKey(on, root);
    this.repo = root ? repository({ exec: (command, args, options) => exec(command, args, { cwd: root, on, ...options }), read: (path) => readTextFile(join(root, path), { on }) }) : null;
    this.files = [];
    this.limited = false;
    this.branch = null;
    this.base = null;
    this.current = null;
    this.shownDiff = null;
    this.error = null;
    this.problem = null;
    this.composing = null;
    this.found = new Map();
    this.loaded = false;
    this.loading = null;
    this.again = false;
    this.dirty = false;
    this.pollAt = 0;
    this.quietUntil = 0;
    this.diff.clear();
  }

  setTyping(field, on, cx) {
    if (on) this.typing = field;
    else if (this.typing === field) this.typing = null;
    cx.notify();
  }

  follow(cx) {
    const where = locate(focused(), panes(), spaces().find((space) => space.active));
    const on = where.machine ?? null;
    this.pane = where.pane;
    if (where.cwd === this.cwd && on === this.cwdOn) return;
    this.cwd = where.cwd;
    this.cwdOn = on;
    if (!where.cwd) return this.visit(null, on, cx);
    const asked = placeKey(on, where.cwd);
    if (this.tops.has(asked)) return this.visit(this.tops.get(asked), on, cx);
    const { cwd } = where;
    cx.spawn(async (cx) => {
      const result = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
      const top = result?.code === 0 ? result.stdout.trim() || null : null;
      if (top) this.tops.set(asked, top);
      if (this.cwd !== cwd || this.cwdOn !== on) return;
      this.visit(top, on, cx);
      if (!top) this.loaded = true;
      cx.notify();
    });
  }

  visit(root, on, cx) {
    if (this.place === placeKey(on, root)) return;
    this.keepDraft();
    this.reset(root, on);
    this.message.set_value("");
    this.watch(cx);
    this.load(cx);
  }

  watch(cx) {
    this.watching?.cancel();
    this.watching = null;
    const mine = ++this.watches;
    const { root, on } = this;
    if (!root || on) return;
    cx.spawn(async (cx) => {
      for (;;) {
        try {
          this.watching = watchFolder(root);
          await this.watching;
        } catch {
          return;
        }
        if (this.watches !== mine) return;
        if (Date.now() < this.quietUntil || window()?.active === false) this.dirty = true;
        else this.load(cx);
      }
    });
  }

  tick(cx) {
    if (!this.repo || this.loading || this.busy || window()?.active === false) return;
    const now = Date.now();
    if (now >= this.pollAt || (this.dirty && now >= this.quietUntil)) this.load(cx);
  }

  load(cx) {
    const { repo } = this;
    if (!repo) return;
    if (this.loading) {
      this.again = true;
      return;
    }
    this.loading = repo;
    this.dirty = false;
    const started = Date.now();
    cx.spawn(async (cx) => {
      try {
        await this.read(repo);
      } catch (error) {
        if (this.repo === repo) this.error = error.message;
      }
      if (this.repo !== repo) return;
      const took = Date.now() - started;
      this.loading = null;
      this.loaded = true;
      this.quietUntil = Date.now() + (took < SLOW_MS ? 0 : nextWait(took, 0));
      this.pollAt = Date.now() + nextWait(took, POLL_MS);
      cx.notify();
      if (!this.again) return;
      this.again = false;
      this.load(cx);
    });
  }

  async read(repo) {
    const { mode } = this;
    const state = await repo.base();
    if (this.repo !== repo) return;
    if (!state) throw new Error("Not a git repository");
    const { base, commits } = chooseBase(state);
    const picked = commits ? state.bases.find((one) => one.name === base) : null;
    const { files, limited } = await repo.files(mode === "branch" ? picked?.mergeBase : null);
    if (this.repo !== repo) return;
    this.branch = branchName(state);
    this.base = picked;
    const { viewed } = this.review();
    const marked = files.filter((file) => isMarked(file, viewed));
    const hashes = await repo.hashes(marked.filter((file) => !file.after).map((file) => file.path));
    if (this.repo !== repo || this.mode !== mode) return;
    const before = new Map(this.files.map((file) => [fileKey(file), file]));
    for (const file of files) {
      if (marked.includes(file)) file.signature = signatureOf(file, hashes[file.path]);
      if (file.fresh) file.add = before.get(fileKey(file))?.add ?? 0;
    }
    this.files = files;
    await this.learnTops(repo);
    if (this.repo !== repo) return;
    this.limited = limited;
    this.error = null;
    const file = sameFile(files, this.current) ?? files[0] ?? null;
    this.current = file && fileKey(file);
    if (file) await this.readDiff(repo, file);
    else this.closeDiff();
  }

  topOf(cwd) {
    return this.tops.get(placeKey(this.on, cwd)) ?? null;
  }

  async learnTops(repo) {
    if (!this.review().notes.length && !this.checks.failing()) return;
    const near = (agent) => panes().find((pane) => pane.pane === agent.pane)?.cwd;
    const folders = new Set(agents().map(near).filter((cwd) => cwd && (cwd === this.root || cwd.startsWith(`${this.root}/`)) && !this.topOf(cwd)));
    for (const cwd of folders) {
      const top = await repo.top(cwd);
      if (this.repo !== repo) return;
      if (top) this.tops.set(placeKey(this.on, cwd), top);
    }
  }

  async locateNotes(repo, notes) {
    const found = new Map();
    for (const path of new Set(notes.map((note) => note.path))) {
      const mine = notes.filter((note) => note.path === path);
      if (mine.some((note) => note.side === "new")) {
        const text = await repo.now(path);
        const lines = text && numbered(text);
        for (const note of mine) if (note.side === "new") found.set(note.id, lines ? findNote(lines, note) : null);
      }
      if (mine.every((note) => note.side === "new")) continue;
      const patches = [];
      for (const file of this.files.filter((one) => one.path === path)) {
        const result = await repo.diff(file, this.base?.mergeBase).catch(() => null);
        if (result) patches.push(parsePatch(result.text));
      }
      for (const note of mine) if (note.side === "old") found.set(note.id, findOld(patches, note));
    }
    return found;
  }

  async followNotes(repo, path) {
    const notes = this.review().notes.filter((note) => note.path === path);
    const key = this.storeKey();
    const found = notes.length ? await this.locateNotes(repo, notes) : new Map();
    if (this.repo !== repo) return;
    this.found = found;
    const gone = new Set(notes.filter((note) => note.sent && found.get(note.id) == null).map((note) => note.id));
    if (gone.size) this.saveNotes(key, (kept) => kept.filter((note) => !gone.has(note.id)));
  }

  placeNotes() {
    const file = this.shownFile();
    const notes = file ? this.review().notes.filter((note) => note.path === file.path && this.found.has(note.id)) : [];
    this.diff.setNotes(
      notes.map((note) => {
        const line = this.found.get(note.id);
        return { note, line, state: line == null ? "outdated" : note.sent ? "sent" : "open" };
      }),
    );
  }

  saveNotes(key, change) {
    const { notes } = reviewIn(shared(STORE_KEY), key);
    setShared(STORE_KEY, withReview(shared(STORE_KEY), key, { notes: change(notes) }, Date.now()));
  }

  draftKey({ repoKey, path, side, from, id }) {
    return id ?? JSON.stringify([repoKey, path, side, from]);
  }

  compose(span, cx, note = null) {
    const file = this.shownFile();
    if (!file) return;
    this.keepDraft();
    const line = note ? (this.found.get(note.id) ?? note.from) : span.from;
    this.composing = { ...span, path: file.path, id: note?.id ?? null, line, repoKey: this.storeKey() };
    this.area.set_value(this.drafts.get(this.draftKey(this.composing)) ?? note?.text ?? "");
    this.diff.mark({ side: span.side, from: line, to: line + span.code.length - 1 });
    this.area.focus();
    cx.notify();
  }

  keepDraft() {
    if (!this.composing) return;
    const key = this.draftKey(this.composing);
    if (this.area.value().trim()) this.drafts.set(key, this.area.value());
    else this.drafts.delete(key);
  }

  stopComposing(cx, keep = true) {
    if (!this.composing) return;
    if (keep) this.keepDraft();
    else this.drafts.delete(this.draftKey(this.composing));
    this.composing = null;
    this.area.set_value("");
    this.diff.mark(null);
    this.typing = null;
    this.handle.focus();
    cx.notify();
  }

  saveNote(cx) {
    const { composing } = this;
    const text = this.area.value().trim();
    if (!composing || !text) return;
    const { path, side, code, before, after, line, id, repoKey } = composing;
    const own = id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    this.saveNotes(repoKey, (notes) => (notes.some((note) => note.id === id) ? notes.map((note) => (note.id === id ? { ...note, text, sent: false } : note)) : [...notes, { id: own, path, side, from: line, code, before, after, text, sent: false }]));
    if (!this.found.has(own)) this.found.set(own, line);
    this.stopComposing(cx, false);
    this.placeNotes();
    const { repo } = this;
    cx.spawn(async (cx) => {
      await this.learnTops(repo);
      cx.notify();
    });
  }

  deleteNote(note, cx) {
    if (this.composing?.id === note.id) this.stopComposing(cx, false);
    this.saveNotes(this.storeKey(), (notes) => notes.filter((one) => one.id !== note.id));
    this.placeNotes();
    cx.notify();
  }

  clearSent(cx) {
    this.saveNotes(this.storeKey(), (notes) => notes.filter((note) => !note.sent));
    this.placeNotes();
    cx.notify();
  }

  candidates() {
    return agentsAt({ agents: agents(), panes: panes(), on: this.on, root: this.root, topOf: (cwd) => this.topOf(cwd) });
  }

  agent(list = this.candidates()) {
    const tab = this.wide ? reviewTab(this.on, this.root)?.from : focused()?.tab;
    return pickAgent(list, { chosen: shared(AGENT_KEY)?.[this.place], tab });
  }

  titleOf(agent) {
    const tab = spaces().flatMap((space) => space.tabs ?? []).find((one) => one.id === agent.tab);
    return agentTitle(agent, tab);
  }

  chooseAgent(list, current) {
    const choices = list.map((agent) => ({ address: agent.address, title: this.titleOf(agent), program: agent.program }));
    openOverlay({ mod: CHANGES.name, kind: "popup", width: AGENT_MENU.width, height: AGENT_MENU.height(choices.length), props: { role: AGENT_MENU.role, choices, current: current?.address ?? null, place: this.place } });
  }

  waiting() {
    return this.waits && this.root ? this.waits.on(this.root) : [];
  }

  deliver(cx) {
    if (this.sending || !this.repo) return;
    const { repo } = this;
    const key = this.storeKey();
    const notes = this.review().notes.filter((note) => !note.sent);
    const done = this.waiting().length > 0;
    const agent = done ? null : this.agent();
    if (!done && (!agent || !notes.length)) return;
    this.sending = true;
    cx.spawn(async (cx) => {
      try {
        const found = await this.locateNotes(repo, notes);
        const text = notes.length ? messageOf(notes.map((note) => ({ ...note, line: found.get(note.id) ?? null })), { branch: this.branch }) : "";
        if (done) await this.waits.answer(this.root, text);
        else await sendTo(agent, text, "notes");
        this.saveNotes(key, (kept) => kept.map((note) => (notes.some((one) => one.id === note.id && one.text === note.text) ? { ...note, sent: true } : note)));
        if (this.repo === repo) this.placeNotes();
      } catch (error) {
        notify({ title: done ? "Couldn't answer the agent" : `Couldn't send the notes to ${this.titleOf(agent)}`, body: error.message, level: "error" });
      }
      this.sending = false;
      cx.notify();
    });
    cx.notify();
  }

  closeDiff() {
    this.current = null;
    this.shownDiff = null;
    this.diff.clear();
  }

  async readDiff(repo, file) {
    const key = fileKey(file);
    let result;
    try {
      result = await repo.diff(file, this.base?.mergeBase);
    } catch (error) {
      if (this.repo === repo && this.current === key) {
        this.shownDiff = { key, note: error.message };
        this.diff.clear();
      }
      return;
    }
    if (this.repo !== repo || this.current !== key) return;
    file.signature = signatureOf(file, result.hash);
    await this.followNotes(repo, file.path);
    if (this.repo !== repo || this.current !== key) return;
    const same = this.shownDiff?.key === key;
    if (same && this.shownDiff.text === result.text) {
      if (file.fresh) file.add = this.shownDiff.add;
      this.placeNotes();
      return;
    }
    const patch = parsePatch(result.text);
    if (file.fresh) file.add = countsOf(patch).add;
    this.shownDiff = { key, text: result.text, add: file.add };
    const { marked } = this.diff;
    this.diff.show(patch, file.path, { keep: same });
    if (same) this.diff.mark(marked);
    this.placeNotes();
  }

  pick(file, cx) {
    if (!file) return;
    const key = fileKey(file);
    if (this.current === key && this.shownDiff?.key === key) return;
    this.stopComposing(cx);
    this.current = key;
    this.shownDiff = null;
    this.diff.clear();
    this.revealFile();
    const { repo } = this;
    cx.spawn(async (cx) => {
      await this.readDiff(repo, file);
      cx.notify();
    });
    cx.notify();
  }

  listed() {
    return groupsOf(this.files, this.base?.name).flatMap((group) => [{ group }, ...group.files.map((file) => ({ file }))]);
  }

  revealFile() {
    const at = this.listed().findIndex((row) => row.file && fileKey(row.file) === this.current);
    if (at >= 0) this.listScroll.scroll_to_item(at);
  }

  shownFile() {
    return this.files.find((file) => fileKey(file) === this.current) ?? null;
  }

  storeKey() {
    return storeKey({ on: this.on, root: this.root, branch: this.branch });
  }

  review() {
    return reviewIn(shared(STORE_KEY), this.storeKey());
  }

  saveReview(change) {
    setShared(STORE_KEY, withReview(shared(STORE_KEY), this.storeKey(), change, Date.now()));
  }

  setMode(mode, cx) {
    if (mode === this.mode || (mode === "branch" && !this.base)) return;
    this.mode = mode;
    remember(MODE_KEY, mode);
    this.load(cx);
    cx.notify();
  }

  setSplit(split, cx) {
    this.wantSplit = split;
    remember(SPLIT_KEY, split ? "split" : "unified");
    this.arrange();
    cx.notify();
  }

  arrange() {
    this.diff.setSplit(this.wide && this.wantSplit && this.width >= SPLIT_LEAST);
  }

  comparing() {
    return this.mode === "branch" && this.base ? "branch" : "uncommitted";
  }

  markViewed(file, cx) {
    if (!file) return;
    const { repo } = this;
    cx.spawn(async (cx) => {
      if (!file.signature) {
        const hashes = await repo.hashes(file.after ? [] : [file.path]).catch(() => ({}));
        if (this.repo !== repo) return;
        file.signature = signatureOf(file, hashes[file.path]);
      }
      if (!file.signature) return notify({ title: "Can't mark this file viewed", body: `${file.path} isn't a regular file`, level: "warning" });
      this.saveReview({ viewed: toggleViewed(this.review().viewed, file) });
      const { viewed } = this.review();
      if (isViewed(file, viewed) && fileKey(file) === this.current) this.pick(stepFile(this.files, this.current, 1, viewed), cx);
      cx.notify();
    });
  }

  change(work, cx) {
    if (this.busy || !this.repo) return;
    const { repo } = this;
    this.busy = true;
    this.problem = null;
    cx.spawn(async (cx) => {
      try {
        await work(repo);
      } catch (error) {
        if (this.repo === repo) this.problem = error.message;
      }
      this.busy = false;
      this.load(cx);
      cx.notify();
    });
    cx.notify();
  }

  moveFile(file, cx) {
    this.change((repo) => (file.group === "staged" ? repo.unstage([file.path]) : repo.stage([file.path])), cx);
  }

  hunkAction(file = this.shownFile()) {
    if (!file || file.group === "branch" || file.conflict || !this.diff.patch || !hunkPatch(this.diff.patch, 0)) return null;
    return file.group === "staged" ? "Unstage hunk" : "Stage hunk";
  }

  moveHunk(index, cx) {
    const file = this.shownFile();
    if (!this.hunkAction(file) || this.shownDiff?.key !== fileKey(file)) return;
    const text = hunkPatch(this.diff.patch, index);
    if (!text) return;
    const staged = file.group === "staged";
    this.change(async (repo) => {
      if (await repo.hunk(text, staged)) return;
      notify({ title: `Couldn't ${staged ? "unstage" : "stage"} the hunk`, body: `${file.path} changed since it was read. The diff is up to date now.`, level: "warning" });
    }, cx);
  }

  openGap(row, cx) {
    const file = this.shownFile();
    const { repo, shownDiff } = this;
    if (!file || file.letter === "D") return;
    cx.spawn(async (cx) => {
      const lines = await repo.lines(file).catch(() => null);
      if (!lines || this.shownDiff !== shownDiff || !this.diff.patch) return;
      const gap = gapBefore(this.diff.patch.hunks, row.hunk);
      const end = gap.next - 1 + gap.count;
      const wanted = Math.min(gap.count, gap.count - row.count + GAP_STEP);
      this.diff.open(row.hunk, lines.slice(end - wanted, end));
      cx.notify();
    });
  }

  commit(cx) {
    const message = this.message.value().trim();
    if (!message || !this.files.length || this.comparing() === "branch") return;
    const stagedOnly = this.files.some((file) => file.group === "staged");
    this.change(async (repo) => {
      await repo.commit(message, stagedOnly);
      if (this.repo === repo) this.message.set_value("");
    }, cx);
  }

  edit(file) {
    const first = this.diff.patch?.hunks[this.diff.hunk];
    openFile({ root: this.root, relative: file.path, cwd: this.cwd ?? this.root, on: this.on }, { pane: this.pane, line: first?.next || 1 });
  }

  async close() {
    this.waits?.close();
    if (this.worker || this.menu) return;
    this.watches += 1;
    this.watching?.cancel();
  }

  reviewButton(t) {
    return iconButton("changes-review", { icon: "columns-2", tooltip: "Open review", stop: true, onClick: () => openReview({ on: this.on, root: this.root }) }, t);
  }

  header(t) {
    return paneHeader(
      "changes-head",
      {
        icon: "git-compare",
        title: "Changes",
        chip: this.files.length ? chip(`${this.files.length} ${this.files.length === 1 ? "file" : "files"}`, {}, t) : null,
        place: panePlace(this.root, this.branch, home()),
        actions: [...(this.root ? [this.reviewButton(t)] : []), iconButton("changes-close", { icon: "x", tooltip: "Close", stop: true, onClick: () => run("layout.hide", { id: "panel" }) }, t)],
      },
      t,
    )
      .bg(t.surface)
      .rounded_t(BODY_RADIUS);
  }

  filterBar(t) {
    const { add, del } = totals(this.files);
    const { viewed } = this.review();
    const seen = this.files.filter((file) => isViewed(file, viewed)).length;
    const mode = this.comparing();
    const reason = this.base ? `Everything since ${this.base.name}, committed or not` : "No commits since the base: Uncommitted shows it all";
    return paneFilter(
      "changes-filter",
      [
        ...(this.wide
          ? [
              iconButton("changes-list-toggle", {
                icon: "panel-left",
                size: "sm",
                selected: this.listShown,
                tooltip: this.listShown ? "Hide the files" : "Show the files",
                onClick: (cx) => {
                  this.listShown = !this.listShown;
                  cx.notify();
                },
              }, t),
            ]
          : []),
        segmentGroup(
          "changes-mode",
          [
            segment("changes-uncommitted", { label: "Uncommitted", size: "sm", selected: mode === "uncommitted", onClick: (cx) => this.setMode("uncommitted", cx) }, t),
            segment("changes-branch", { label: "Branch", size: "sm", selected: mode === "branch", tooltip: reason, onClick: (cx) => this.setMode("branch", cx) }, t).when(!this.base, (el) => el.opacity(0.4)),
          ],
          t,
          { size: "sm" },
        ),
        ...(this.wide
          ? [
              segmentGroup(
                "changes-look",
                [
                  segment("changes-split", { label: "Split", size: "sm", selected: this.diff.split, tooltip: this.width < SPLIT_LEAST ? `Split needs ${SPLIT_LEAST}px` : "Side by side", onClick: (cx) => this.setSplit(true, cx) }, t).when(this.width < SPLIT_LEAST, (el) => el.opacity(0.4)),
                  segment("changes-unified", { label: "Unified", size: "sm", selected: !this.diff.split, onClick: (cx) => this.setSplit(false, cx) }, t),
                ],
                t,
                { size: "sm" },
              ),
            ]
          : []),
        div().flex_1().min_w(0).truncate().text_right().text_size(TEXT.base).text_color(t.dim).child(this.wide ? panePlace(this.root, this.branch, home()) : ""),
        ...(add ? [div().flex_none().text_size(TEXT.md).text_color(t.ansi2).child(`+${add}`)] : []),
        ...(del ? [div().flex_none().text_size(TEXT.md).text_color(t.ansi1).child(`−${del}`)] : []),
        ...(this.files.length ? [div().flex_none().pr(4).text_size(TEXT.md).text_color(t.dim).child(`${seen} of ${this.files.length} viewed`)] : []),
      ],
      t,
    ).bg(t.surface).when(this.wide, (el) => el.pt(2));
  }

  fileRow(file, viewed, t) {
    const seen = isViewed(file, viewed);
    const written = this.review().notes.filter((note) => note.path === file.path).length;
    const folder = folderOf(file.path);
    const staged = file.group === "staged";
    return h_flex()
      .id(`changes-file-${fileKey(file)}`)
      .h(FILE_ROW)
      .flex_none()
      .pl(8)
      .pr(4)
      .gap(8)
      .items_center()
      .rounded(7)
      .cursor_pointer()
      .when(fileKey(file) === this.current, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_event, cx) => this.pick(file, cx))
      .child(div().w(10).flex_none().text_size(TEXT.md).text_color(t[LETTER[file.letter]] ?? t.muted).child(file.letter))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(6)
          .items_center()
          .when(seen, (el) => el.opacity(0.5))
          .child(div().min_w(0).truncate().text_size(TEXT.xl).child(nameOf(file.path)))
          .child(div().flex_1().min_w(0).truncate().text_size(TEXT.md).text_color(t.dim).child(folder)),
      )
      .when(written > 0, (el) => el.child(h_flex().flex_none().gap(3).items_center().text_size(TEXT.md).text_color(t.accent).child(icon("message-square", { size: ICON_SIZE.sm, color: t.accent })).child(String(written))))
      .when(seen, (el) => el.child(icon("check", { size: ICON_SIZE.sm, color: t.done })))
      .when(file.add > 0, (el) => el.child(div().flex_none().text_size(TEXT.md).text_color(t.ansi2).child(`+${file.add}`)))
      .when(file.del > 0, (el) => el.child(div().flex_none().text_size(TEXT.md).text_color(t.ansi1).child(`−${file.del}`)))
      .when(file.group !== "branch" && !file.conflict, (el) =>
        el.child(iconButton(`changes-stage-${fileKey(file)}`, { icon: staged ? "minus" : "plus", size: "sm", tooltip: staged ? "Unstage" : "Stage", stop: true, onClick: (cx) => this.moveFile(file, cx) }, t)),
      );
  }

  fileList(t) {
    const { viewed } = this.review();
    return v_flex()
      .id("changes-list")
      .size_full()
      .overflow_y_scroll()
      .track_scroll(this.listScroll)
      .px(6)
      .pb(6)
      .children(this.listed().map(({ group, file }) => (group ? h_flex().h(GROUP_ROW).flex_none().px(8).items_end().pb(4).child(div().w_full().child(heading(group.label, t, group.files.length))) : this.fileRow(file, viewed, t))));
  }

  listHeight() {
    const rows = this.listed().reduce((sum, row) => sum + (row.group ? GROUP_ROW : FILE_ROW), 6);
    return Math.min(rows, Math.max(LIST_LEAST, Math.round((this.height || 600) * LIST_SHARE)));
  }

  emptyNote() {
    if (this.error) return this.error;
    if (!this.root) return this.cwd && !this.loaded ? "Loading changes…" : this.cwd ? "Not a git repository" : "No folder to look in";
    if (!this.loaded) return "Loading changes…";
    return this.comparing() === "branch" ? `Nothing changed since ${this.base.name}` : "No uncommitted changes";
  }

  diffNote(file) {
    if (this.shownDiff?.note) return this.shownDiff.note;
    if (!this.shownDiff) return "Loading the diff…";
    const { patch } = this.diff;
    if (patch?.binary) return "Binary file: no lines to show";
    if (patch?.conflict) return "This file has a conflict: resolve it in your editor";
    if (patch?.cut && !patch.hunks.length) return "This diff is too large to show";
    if (!patch?.hunks.length) return file.letter === "A" ? "An empty file" : file.letter === "D" ? "An empty file, deleted" : "Only the file's mode changed";
    return null;
  }

  fileHead(file, t) {
    const seen = isViewed(file, this.review().viewed);
    return h_flex()
      .id("changes-file-head")
      .h(36)
      .flex_none()
      .pl(12)
      .pr(6)
      .gap(6)
      .items_center()
      .border_t_1()
      .border_b_1()
      .border_color(t.foreground + "0F")
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.base).text_color(t.muted).child(file.path))
      .when(file.letter !== "D", (el) => el.child(iconButton("changes-edit", { icon: "external-link", size: "sm", tooltip: "Open the file", onClick: () => this.edit(file) }, t)))
      .child(button("changes-viewed", { label: "Viewed", icon: seen ? "check" : "eye", size: "sm", variant: seen ? "tinted" : "secondary", tooltip: seen ? "Take the mark away" : "Mark as viewed and go to the next file", onClick: (cx) => this.markViewed(file, cx) }, t));
  }

  diffPane(t) {
    const file = this.shownFile();
    if (!file) return v_flex().flex_1();
    const note = this.diffNote(file);
    const now = settings();
    const look = { zoom: now.zoom ?? 1, font: now.font_family ?? "JetBrains Mono", action: this.hunkAction(file) };
    return v_flex()
      .flex_1()
      .min_h(0)
      .min_w(0)
      .child(this.fileHead(file, t))
      .when(note != null, (el) => el.child(div().p(12).text_size(TEXT.base).text_color(t.dim).child(note)))
      .when(note == null, (el) => el.child(this.diff.draw(look, t)))
      .when(note == null && this.diff.patch.cut, (el) => el.child(div().flex_none().px(12).py(4).text_size(TEXT.md).text_color(t.dim).child("Too long to show whole: this is the start of the diff")));
  }

  composer(t) {
    const { composing } = this;
    const written = Boolean(this.area.value().trim());
    const now = settings();
    return v_flex()
      .id("changes-composer")
      .flex_none()
      .p(8)
      .gap(6)
      .border_t_1()
      .border_color(t.foreground + "0F")
      .child(h_flex().px(4).items_center().text_size(TEXT.md).text_color(t.muted).child(div().flex_1().min_w(0).truncate().child(linesLabel(composing.line, composing.code.length, composing.side))))
      .child(textareaField(this.area, t, { focused: this.typing === "note", mono: now.font_family ?? "JetBrains Mono" }))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().flex_1())
          .child(button("changes-note-cancel", { label: "Cancel", size: "sm", variant: "ghost", tooltip: "Cancel  Esc", onClick: (cx) => this.stopComposing(cx) }, t))
          .child(button("changes-note-save", { label: "Save note", size: "sm", variant: "primary", disabled: !written, tooltip: "Save  ⌘↩", onClick: (cx) => this.saveNote(cx) }, t)),
      );
  }

  sendBar(t) {
    const { notes } = this.review();
    const open = notes.filter((note) => !note.sent).length;
    const waiting = this.waiting().length > 0;
    if (!notes.length && !waiting) return null;
    const list = waiting ? [] : this.candidates();
    const agent = this.agent(list);
    const count = `${open} ${open === 1 ? "note" : "notes"}`;
    const able = !this.sending && (waiting || (open > 0 && agent != null));
    return h_flex()
      .id("changes-send")
      .flex_none()
      .px(8)
      .py(6)
      .gap(8)
      .items_center()
      .border_t_1()
      .border_color(t.foreground + "0F")
      .bg(t.accent + "0A")
      .when(waiting, (el) => el.child(div().flex_1().min_w(0).truncate().px(4).text_size(TEXT.base).text_color(t.muted).child("An agent is waiting for your review")))
      .when(!waiting && agent != null, (el) => el.child(chipButton("changes-agent", { text: this.titleOf(agent).slice(0, 32), size: "md", tone: agent.status === "blocked" ? "blocked" : "neutral", tooltip: "Choose the agent", onClick: () => this.chooseAgent(list, agent) }, t)).child(div().flex_1()))
      .when(!waiting && agent == null, (el) => el.child(div().flex_1().min_w(0).truncate().px(4).text_size(TEXT.base).text_color(t.dim).child("No agent works in this repository")))
      .when(notes.length > open, (el) => el.child(button("changes-clear", { label: "Clear sent", size: "sm", variant: "ghost", onClick: (cx) => this.clearSent(cx) }, t)))
      .when(waiting || open > 0, (el) =>
        el.child(button("changes-send-button", { label: waiting ? (open ? `Done · ${count}` : "Done") : `Send ${count}`, icon: waiting ? "check" : "message-square", size: "sm", variant: "primary", loading: this.sending, disabled: !able, onClick: (cx) => able && this.deliver(cx) }, t)),
      );
  }

  commitBar(t) {
    const enabled = Boolean(this.message.value().trim()) && this.files.length > 0 && !this.busy;
    return h_flex()
      .id("changes-commit")
      .flex_none()
      .p(8)
      .gap(8)
      .items_center()
      .border_t_1()
      .border_color(t.foreground + "0F")
      .child(div().flex_1().min_w(0).child(input(this.message, t, { focused: this.typing === "message" })))
      .child(button("changes-commit-button", { label: commitLabel(this.files, this.busy), variant: "primary", size: "lg", disabled: !enabled, onClick: (cx) => enabled && this.commit(cx) }, t));
  }

  notes(t) {
    return [
      ...(this.limited ? [div().flex_none().px(12).py(4).text_size(TEXT.md).text_color(t.dim).child(`Showing the first ${MOST_FILES.toLocaleString()} changed files`)] : []),
      ...(this.problem ? [div().id("changes-problem").flex_none().px(12).py(4).text_size(TEXT.md).text_color(t.blocked).child(this.problem)] : []),
    ];
  }

  body(t) {
    if (!this.files.length || this.error) return div().flex_1().p(14).text_size(TEXT.lg).text_color(t.dim).child(this.emptyNote());
    if (this.wide) {
      return h_flex()
        .flex_1()
        .min_h(0)
        .w_full()
        .items_stretch()
        .when(this.listShown, (el) => el.child(div().w(LIST_WIDTH).h_full().flex_none().border_r_1().border_color(t.foreground + "0F").child(this.fileList(t))))
        .child(this.diffPane(t));
    }
    return v_flex().flex_1().min_h(0).child(div().h(this.listHeight()).flex_none().child(this.fileList(t))).child(this.diffPane(t));
  }

  onKey(event, cx) {
    if (this.typing) {
      if (this.composing && event.key === "enter" && event.modifiers?.platform) {
        this.saveNote(cx);
        return cx.stop_propagation();
      }
      if (event.key !== "escape") return;
      if (this.composing) {
        this.stopComposing(cx);
        return cx.stop_propagation();
      }
      this.handle.focus();
      return cx.stop_propagation();
    }
    const held = event.modifiers ?? {};
    if (!this.wide || held.control || held.alt || held.platform || held.shift) return;
    const file = this.shownFile();
    const does = {
      j: () => this.pick(stepFile(this.files, this.current, 1), cx),
      k: () => this.pick(stepFile(this.files, this.current, -1), cx),
      n: () => this.diff.step(1),
      p: () => this.diff.step(-1),
      v: () => this.markViewed(file, cx),
      s: () => this.moveHunk(this.diff.hunk, cx),
      u: () => this.setSplit(!this.diff.split, cx),
    }[event.key];
    if (!does) return;
    does();
    cx.stop_propagation();
    cx.notify();
  }

  fitText(cx) {
    const size = settings().font_size ?? TEXT.xl;
    if (size !== this.diff.size)
      cx.spawn(async (cx) => {
        this.diff.setSize(size);
        cx.notify();
      });
  }

  render(cx) {
    if (this.menu) return this.menu.render();
    if (this.worker) return div();
    if (!checking()) {
      if (!this.wide) this.follow(cx);
      this.fitText(cx);
    }
    const t = theme();
    const send = this.sendBar(t);
    const checks = this.checks.render(t);
    return v_flex()
      .id("changes")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .rounded(BODY_RADIUS)
      .text_color(t.foreground)
      .text_size(TEXT.xl)
      .track_focus(this.handle)
      .on_key_down((event, cx) => this.onKey(event, cx))
      .on_size_change((size, cx) => {
        const zoom = settings().zoom ?? 1;
        this.height = size.height / zoom;
        this.width = Math.round(size.width / zoom);
        this.arrange();
        cx.notify();
      })
      .when(!this.wide, (el) => el.child(this.header(t)))
      .child(this.filterBar(t))
      .when(checks != null, (el) => el.child(checks))
      .child(
        paneBody(t)
          .overflow_hidden()
          .child(this.body(t))
          .children(this.notes(t))
          .when(this.composing != null, (el) => el.child(this.composer(t)))
          .when(send != null, (el) => el.child(send))
          .when(this.comparing() === "uncommitted" && this.files.length > 0, (el) => el.child(this.commitBar(t))),
      );
  }
}
