import { View, div } from "gpui-kit";
import { InputState, TextareaState, h_flex, v_flex } from "gpui-base";
import * as fs from "fs/promises";
import { checking, closeOverlay, exec, focused, home, knownAgents, nextCommand, notify, openOverlay, pickFolder, props, readTextFile, run, setShared, settings, shared, spaces, terminals, theme, watchFolder, window, writeTextFile } from "herdr";
import { button, emptyState, heading, icon, iconButton, input, menuHead, menuItem, pill, runPill, TEXT, toneColor, viewCard, viewTile } from "../../kit/kit.js";
import { openMarkdown } from "../../lib/open-markdown.js";
import { spaceColor } from "../../lib/space-colors.js";
import { agentTerminal, DEFAULT_BRANCH, FINAL, graphOf, isTrigger, nodeKind } from "../../lib/workflow.js";
import { barsLayer, drawerLayer, edgesLayer, gridLayer, groupLayer, menuLayer, nodeLayer, noteLayer, noticesLayer, overLayer, portLayer, shapeLayer, toolbarLayer } from "./board.js";
import { bounds, boxesOf, clampZoom, COMET_MS, ease, lerpCamera, lerpPlaces, noteBoxes, simplify, fit, freeSpot, fromMinimap, guides, hitEdge, inPort, LABEL, NODE_W, placesOf, PORT_Y, rectOf, tidy, toScreen, toWorld, touching, zoomAt, ZOOM } from "./canvas.js";
import {
  addNode,
  addNote,
  alignNodes,
  answerText,
  blank,
  connect,
  connectProblem,
  disconnect,
  duplicateNodes,
  duplicateNotes,
  fileName,
  groupNodes,
  history,
  joinArgs,
  modelOf,
  moveNode,
  moveNotes,
  parseAnswer,
  placeAll,
  record,
  redo,
  removeNodes,
  removeNotes,
  renameGroup,
  renameNode,
  replaceSettings,
  serialize,
  setAgent,
  setField,
  setLocked,
  setLoopMax,
  setNote,
  setWorktree,
  splitArgs,
  undo,
  ungroupNodes,
} from "./editor.js";
import {
  authorPrompt,
  checked,
  CHIP_FIELDS,
  chipProblem,
  chooseAgent,
  cli,
  editPrompt,
  groupRuns,
  heightsOf,
  historyFor,
  inputsOf,
  moveTargets,
  itemOf,
  liveRuns,
  missingInputs,
  pillOf,
  refQuery,
  shownRefs,
  RUN_LOOK,
  RUN_POPUP,
  runActions,
  runArgs,
  runPopupHeight,
  RUNS_SHOWN,
  runStatus,
  sameSettings,
  settingsOf,
  SWITCHER,
  switcherGroups,
  switcherHeight,
  tokensOf,
  trustLines,
  untokened,
  viewsOf,
  worktreeLine,
} from "./logic.js";

const ROLES = ["bar", "body", "run", "switcher", "move", "folder", "new"];
const NEW_POPUP = { width: 380, row: 56, head: 22, rule: 9, padding: 12 };
const MONO = "JetBrains Mono";
const VIEW_KEY = "workflows.view";
const MAP_KEY = "workflows.minimap";
const AGO_MS = 30000;
const GLIDE_MS = 280;
const TIDY_MS = 400;
const FRAME_MS = 16;
const POLL_MS = 5000;
const COMMAND_MS = 30000;
const SAVE_MS = 400;
const VERSION_MS = 2 * 60 * 1000;
const REPOS_MS = 60 * 1000;
const TRUST_H = 132;
const TRUST_LINE = 21;
const MOVE_PX = 4;
const PORT_REACH = 18;
const WHEEL_ZOOM = 0.004;
const FIELDS = { agent: ["task", "model"], continue: ["task"], run: ["run"], condition: ["condition"], approve: ["approve", "show"], notify: ["notify", "title"], write: ["write", "text"], comment: ["on", "text"], webhook: [], event: ["event.title", "event.folder"], file: ["file.folder", "file.match"] };
const TRIGGERS_KEY = "workflows.triggers";
const AREAS = { task: 3, notify: 2, text: 2 };
const PLACEHOLDERS = {
  show: "What to show (optional)",
  model: "default",
  title: "Title (the workflow's when empty)",
  notify: "What to show",
  write: "~/notes/file.md",
  on: "42, #42 or its URL",
  text: "What to send",
  "schedule.at": "09:00, 14:00",
  "schedule.every": "30m or 2h",
  "event.title": "Title contains…",
  "event.folder": "In any folder",
  "file.folder": "~/Downloads",
  "file.match": "Any name, or *.pdf",
  worktree: DEFAULT_BRANCH,
};

function fieldsOf(node, workflow) {
  const kind = nodeKind(node);
  if (kind === "start") return workflow?.worktree ? ["worktree"] : [];
  const own = kind === "schedule" ? [node.schedule?.every !== undefined ? "schedule.every" : "schedule.at"] : (FIELDS[kind] ?? []);
  return isTrigger(node) ? [...own, ...Object.keys(workflow?.inputs ?? {}).map((name) => `input.${name}`)] : own;
}

function nested(node, field) {
  const [head, key] = field.split(".");
  if (head === "input") return node.inputs?.[key] ?? "";
  const value = node[head]?.[key];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
}
const GITHUB = { name: "github", label: "GitHub", icon: "github" };

function viewState() {
  const value = shared(VIEW_KEY);
  return value && typeof value === "object" ? value : {};
}

function setView(patch) {
  setShared(VIEW_KEY, { ...viewState(), ...patch });
}

function makeSecret() {
  const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let secret = "";
  for (let index = 0; index < 24; index += 1) secret += letters[Math.floor(Math.random() * letters.length)];
  return secret;
}

function zoomOf() {
  return settings()?.zoom ?? 1;
}

function fieldValue(node, field, workflow = null) {
  if (field === "worktree") return typeof workflow?.worktree === "string" ? workflow.worktree : DEFAULT_BRANCH;
  if (field.includes(".")) return nested(node, field);
  if (field === "run") return joinArgs(node.run);
  if (field === "model") return modelOf(node.agent);
  return node[field] ?? "";
}

function same(field, text, node, workflow = null) {
  if (field === "worktree") return (text.trim() || DEFAULT_BRANCH) === fieldValue(node, field, workflow);
  if (field === "run") return joinArgs(splitArgs(text)) === fieldValue(node, field);
  if (field === "schedule.at") return text.split(/[\s,]+/).filter(Boolean).join(", ") === fieldValue(node, field);
  return text === fieldValue(node, field);
}

async function names(dir, test) {
  try {
    return (await fs.readdir(dir)).filter(test).sort();
  } catch {
    return [];
  }
}

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export default class Workflows extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.role = ROLES.includes(own.role) ? own.role : "body";
    this.repo = own.repo ?? null;
    this.bun = own.bun ?? null;
    this.overlay = own.overlay ?? null;
    if (this.role === "run") return this.initRun(own);
    if (this.role === "move" || this.role === "folder") return this.initPlace(own);
    if (this.role === "new") return this.initNew(own);
    this.paths = null;
    this.workflows = [];
    this.runs = {};
    this.newest = {};
    this.busy = null;
    this.watches = [];
    this.closed = false;
    this.problem = null;
    this.loadedFor = undefined;
    this.loading = false;
    if (this.role === "body") this.initBoard(cx);
    if (this.role === "bar") this.titleState = null;
    if (checking() || !this.repo || !this.bun) return;
    cx.spawn(async (cx) => this.start(cx).catch((error) => this.fail(error, cx)));
    if (this.role !== "switcher") cx.timer.every(AGO_MS, (cx) => window()?.visible !== false && cx.notify());
  }

  initBoard(cx) {
    this.handle = cx.focus_handle();
    this.doc = null;
    this.cameras = {};
    this.camera = null;
    this.viewport = { width: 0, height: 0 };
    this.origin = null;
    this.select();
    this.drag = null;
    this.pan = null;
    this.pull = null;
    this.menu = null;
    this.tool = "select";
    this.showMap = stored(MAP_KEY) === "1";
    this.fields = new Map();
    this.typing = null;
    this.renaming = null;
    this.renameState = InputState.new({ placeholder: "Step name" });
    this.renameState.on("submit", (_e, cx) => this.finishRename(cx));
    this.renameState.on("blur", (_e, cx) => this.renaming && this.finishRename(cx));
    this.noteState = TextareaState.new({ placeholder: "Write a note", rows: 4 });
    this.noteState.on("focus", (_e, cx) => {
      this.typing = "note";
      cx.notify();
    });
    this.noteState.on("blur", (_e, cx) => this.editingNote && this.finishNote(cx));
    this.groupState = InputState.new({ placeholder: "Group name" });
    this.groupState.on("submit", (_e, cx) => this.finishGroupRename(cx));
    this.groupState.on("blur", (_e, cx) => this.renamingGroup && this.finishGroupRename(cx));
    this.answerState = InputState.new({ placeholder: "verdict: approve|changes, notes: text?" });
    this.answerState.on("submit", (_e, cx) => this.saveAnswer(cx));
    this.answerProblem = null;
    this.addSearch = InputState.new({ placeholder: "Search nodes" });
    this.addSearch.on("change", (_e, cx) => cx.notify());
    this.findState = InputState.new({ placeholder: "Find a step" });
    this.findState.on("change", (_e, cx) => cx.notify());
    this.refusal = null;
    this.hover = null;
    this.deleteHot = false;
    this.hotEdges = null;
    this.agents = [];
    this.saveTask = null;
    this.saveError = null;
    this.memo = null;
    this.seenFocus = viewState().focusAt ?? null;
    this.theme = null;
    this.drawerTab = "runs";
    this.versions = null;
    this.preview = null;
    this.versionedAt = {};
  }

  async close() {
    this.closed = true;
    for (const watch of this.watches) watch.cancel();
    if (this.role === "body" && this.doc?.dirty) await this.write(this.doc).catch(() => {});
  }

  command(args) {
    return exec(this.bun, [cli(this.repo), ...args], { timeout: COMMAND_MS });
  }

  fail(error, cx) {
    this.problem = String(error?.message ?? error);
    cx.notify();
  }

  async listen(cx) {
    while (!this.closed) {
      const next = nextCommand();
      if (typeof next?.then !== "function") return;
      this.order(await next, cx);
    }
  }

  order(command, cx) {
    if (command === "focus") this.handle?.focus();
    else if (command === "zoom-in") this.zoomBy(ZOOM.step, cx);
    else if (command === "zoom-out") this.zoomBy(1 / ZOOM.step, cx);
    else if (!this.doc || this.typing || this.renaming || this.renamingGroup || this.menu) return;
    else if (command === "duplicate") this.duplicate(cx);
    else if (command === "select-all") this.selectAll(cx);
    else if (command === "group") this.group(cx);
    else if (command === "ungroup") this.ungroup(cx);
  }

  async start(cx) {
    if (this.role === "body") cx.spawn(async (cx) => this.listen(cx));
    const result = await this.command(["paths"]).catch(() => null);
    try {
      this.paths = JSON.parse(result?.stdout ?? "");
    } catch {
      this.paths = null;
    }
    if (!this.paths) {
      this.problem = (result?.stderr ?? "").trim() || "the workflow command did not answer";
      cx.notify();
      return;
    }
    await this.refreshRepos();
    await this.load();
    if (this.role === "body") this.openDoc();
    cx.notify();
    if (this.role !== "switcher")
      cx.timer.every(REPOS_MS, (cx) => {
        if (window()?.visible === false) return;
        cx.spawn(async (cx) => {
          if (!(await this.refreshRepos())) return;
          await this.load();
          if (this.role === "body") this.openDoc();
          cx.notify();
        });
      });
    if (this.role === "body") {
      const agents = await knownAgents().catch(() => []);
      this.agents = [...agents].sort((a, b) => Number(Boolean(b.installed)) - Number(Boolean(a.installed)));
      cx.notify();
    }
    if (this.role === "switcher") return;
    for (const folder of [this.paths.workflows, this.paths.runs]) cx.spawn(async (cx) => this.follow(folder, cx));
  }

  async follow(folder, cx) {
    while (!this.closed) {
      const watch = watchFolder(folder);
      this.watches.push(watch);
      try {
        await watch;
      } catch {
        await cx.sleep(POLL_MS);
      }
      this.watches = this.watches.filter((one) => one !== watch);
      if (this.closed) return;
      await this.load();
      if (this.role === "body") this.openDoc();
      cx.notify();
    }
  }

  selectedName() {
    const want = viewState().workflow;
    return this.workflows.some((item) => item.name === want) ? want : (this.workflows[0]?.name ?? null);
  }

  item() {
    const name = this.selectedName();
    return this.workflows.find((one) => one.name === name) ?? null;
  }

  async load() {
    this.loading = true;
    const { sources, folders } = await this.sources();
    this.folders = folders;
    const own = sources.map((source) => ({ ...source, repo: null, repoName: null, trusted: true }));
    const repos = (this.repoSources ?? []).map((source) => ({ ...source, folder: null }));
    this.workflows = await Promise.all(
      [...own, ...repos].map(async (source) => ({
        ...itemOf(source.key, (await readTextFile(source.file).catch(() => null)) ?? ""),
        file: source.file,
        folder: source.folder,
        repo: source.repo,
        repoName: source.repoName,
        trusted: source.trusted,
      })),
    );
    const selected = this.selectedName();
    const groups = groupRuns(await names(this.paths.runs, () => true));
    const runs = {};
    for (const [name, list] of Object.entries(groups)) {
      const shown = name === selected && this.role !== "switcher" ? list.slice(0, RUNS_SHOWN) : list.slice(0, 1);
      runs[name] = (await Promise.all(shown.map((entry) => readJson(`${this.paths.runs}/${entry.id}/run.json`)))).filter(Boolean);
    }
    this.runs = runs;
    this.listener = await readJson(`${this.paths.runs}/listener.json`);
    this.loadedFor = selected;
    this.loading = false;
    if (this.role !== "body" || !selected) return;
    const newest = runs[selected]?.[0]?.id ?? null;
    const seen = this.newest[selected];
    this.newest[selected] = newest;
    if (seen !== undefined && newest !== seen && newest && viewState().run !== "newest" && viewState().run !== undefined) setView({ run: "newest" });
  }

  follows(cx) {
    if (!this.paths || this.loading || this.selectedName() === this.loadedFor) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      await this.load();
      if (this.role === "body") this.openDoc();
      cx.notify();
    });
  }

  chosenRun(name) {
    const list = this.runs[name] ?? [];
    const want = viewState().run;
    if (want === null) return null;
    if (want && want !== "newest") return list.find((one) => one.id === want) ?? list[0] ?? null;
    return list[0] ?? null;
  }

  act(key, args, cx, { save = false, title = "Workflow" } = {}) {
    if (this.busy) return;
    this.busy = key;
    cx.notify();
    cx.spawn(async (cx) => {
      if (save && this.doc?.dirty) await this.save(cx);
      const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
      if (result.code !== 0) notify({ title, body: (result.stderr ?? "").replace(/^workflow: /, "").trim() || `${args[0]} failed`, level: "error" });
      this.busy = null;
      await this.load();
      if (this.role === "body") this.openDoc();
      cx.notify();
    });
  }

  talk(name, task) {
    knownAgents()
      .catch(() => [])
      .then((agents) => {
        const agent = chooseAgent(agents);
        if (!agent) {
          notify({ title: "Workflows", body: "No agent is installed to write it with.", level: "warning" });
          return;
        }
        run("tab.new", { space: focused()?.space, name, folder: this.paths.workflows, argv: agent.run, task });
      });
  }

  author() {
    if (this.paths) this.talk("New workflow", authorPrompt({ bun: this.bun, repo: this.repo, workflows: this.paths.workflows }));
  }

  editWithAgent(name) {
    const item = this.workflows.find((one) => one.name === name);
    if (this.paths && name) this.talk(`Edit ${name}`, editPrompt({ bun: this.bun, repo: this.repo, workflows: this.paths.workflows, name, file: item?.repo ? item.file : null }));
  }

  async refreshRepos() {
    const result = await this.command(["sources", "--json"]).catch(() => null);
    let list = [];
    try {
      list = JSON.parse(result?.stdout ?? "[]");
    } catch {
      list = [];
    }
    const changed = JSON.stringify(list) !== JSON.stringify(this.repoSources ?? []);
    this.repoSources = Array.isArray(list) ? list : [];
    return changed;
  }

  fileArgs(item) {
    return item?.repo ? ["--file", item.file] : [];
  }

  createBlank(cx) {
    if (!this.paths || this.busy === "new") return;
    this.busy = "new";
    cx.spawn(async (cx) => {
      const result = await this.command(["templates", "--json"]).catch(() => null);
      this.busy = null;
      let templates = [];
      try {
        templates = JSON.parse(result?.stdout ?? "[]");
      } catch {
        templates = [];
      }
      if (this.overlay) closeOverlay(this.overlay);
      const height = NEW_POPUP.padding + NEW_POPUP.row + (templates.length ? NEW_POPUP.rule + NEW_POPUP.head + templates.length * NEW_POPUP.row : 0);
      openOverlay({ mod: "workflows", kind: "popup", width: NEW_POPUP.width, height, props: { role: "new", templates, here: this.focusedFolder(), repo: this.repo, bun: this.bun } });
      cx.notify();
    });
  }

  initNew(own) {
    this.templates = Array.isArray(own.templates) ? own.templates : [];
    this.here = own.here ?? null;
    this.making = null;
  }

  make(template, cx) {
    if (this.making) return;
    this.making = template ?? "blank";
    cx.notify();
    cx.spawn(async (cx) => {
      const args = ["new", ...(template ? ["--template", template] : []), ...(this.here ? ["--here", this.here] : []), "--json"];
      const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
      this.making = null;
      try {
        if (result.code !== 0) throw new Error((result.stderr ?? "").replace(/^workflow: /, "").trim() || "it wasn't written");
        setView({ workflow: JSON.parse(result.stdout).key, run: "newest" });
        closeOverlay(this.overlay);
      } catch (error) {
        notify({ title: "Workflows", body: `Could not make the workflow: ${error?.message ?? error}`, level: "error" });
      }
      cx.notify();
    });
  }

  newPopup(t) {
    return v_flex()
      .id("workflows-new-popup")
      .size_full()
      .p(6)
      .gap(2)
      .child(menuItem("workflows-new-blank", { icon: this.making === "blank" ? "loader-circle" : "plus", label: "Blank canvas", description: "a start and nothing else", onClick: (cx) => this.make(null, cx) }, t))
      .when(this.templates.length > 0, (el) =>
        el
          .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
          .child(menuHead("Templates", {}, t))
          .children(this.templates.map((one) => menuItem(`workflows-new-${one.id}`, { icon: this.making === one.id ? "loader-circle" : one.icon, label: one.title, description: one.about || null, detail: one.from ? "extra" : null, onClick: (cx) => this.make(one.id, cx) }, t))),
      );
  }

  openRunPopup(item, { from = null, only = null, inputs: given = null } = {}) {
    if (!item?.workflow) return;
    const workflow = this.doc?.name === item.name ? this.doc.workflow : item.workflow;
    const inputs = inputsOf(workflow).map((one) => ({ ...one, value: given?.[one.name] ?? one.value }));
    const local = (spaces() ?? []).filter((space) => !space.machine);
    const worktree = worktreeLine(workflow, item.name, this.runs[item.name], Object.fromEntries(inputs.map((one) => [one.name, one.value])), { from, only });
    const trust = item.repo && !item.trusted ? { repoName: item.repoName, lines: trustLines(workflow) } : null;
    openOverlay({
      mod: "workflows",
      kind: "dialog",
      width: RUN_POPUP.width,
      height: runPopupHeight(inputs.length, local.length, worktree != null) + (trust ? TRUST_H + trust.lines.length * TRUST_LINE : 0),
      props: { role: "run", workflow: item.name, title: workflow.title ?? item.name, inputs, from, only, worktree, file: item.repo ? item.file : null, trust, repo: this.repo, bun: this.bun },
    });
  }

  openSwitcher() {
    const heads = switcherGroups(this.workflows, this.folders ?? []).filter((group) => group.label).length;
    openOverlay({ mod: "workflows", kind: "popup", width: SWITCHER.width, height: switcherHeight(this.workflows.length, heads), props: { role: "switcher", repo: this.repo, bun: this.bun } });
  }

  fileOf(key) {
    return this.workflows.find((item) => item.name === key)?.file ?? `${this.paths.workflows}/${key}.json`;
  }

  async sources() {
    const top = (await names(this.paths.workflows, () => true)) ?? [];
    const sources = [];
    const folders = [];
    for (const entry of top) {
      if (entry.endsWith(".json")) {
        sources.push({ key: entry.slice(0, -5), file: `${this.paths.workflows}/${entry}`, folder: null });
        continue;
      }
      if (entry.startsWith(".") || entry.includes(".")) continue;
      let inside = null;
      try {
        inside = (await fs.readdir(`${this.paths.workflows}/${entry}`)).filter((file) => file.endsWith(".json")).sort();
      } catch {
        inside = null;
      }
      if (!inside) continue;
      folders.push(entry);
      for (const file of inside) sources.push({ key: `${entry}/${file.slice(0, -5)}`, file: `${this.paths.workflows}/${entry}/${file}`, folder: entry });
    }
    return { sources, folders };
  }

  openMove(item, event) {
    openOverlay({ mod: "workflows", kind: "popup", width: 240, height: 12 + (moveTargets(item.name, this.folders ?? []).length + 2) * 32, at: "pointer", props: { role: "move", key: item.name, folders: this.folders ?? [], repo: this.repo, bun: this.bun } });
  }

  openNewFolder() {
    openOverlay({ mod: "workflows", kind: "dialog", width: 340, height: 150, props: { role: "folder", folders: this.folders ?? [], repo: this.repo, bun: this.bun } });
  }

  initPlace(own) {
    this.key = own.key ?? null;
    this.folders = Array.isArray(own.folders) ? own.folders : [];
    this.asking = this.role === "folder";
    this.placeProblem = null;
    this.placing = false;
    this.placeState = InputState.new({ placeholder: "Folder name" });
    this.placeState.on("submit", (_e, cx) => this.place(cx));
  }

  place(cx, to = null) {
    if (this.placing) return;
    const folder = this.placeState.value().trim();
    const target = to ?? (this.key ? `${folder}/${this.key.split("/").pop()}` : folder);
    if (!target) return;
    this.placing = true;
    this.placeProblem = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const args = this.key ? ["move", this.key, target, "--json"] : ["folder", target];
      const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
      this.placing = false;
      if (result.code === 0) {
        if (this.key) setView({ workflow: target, run: "newest" });
        closeOverlay(this.overlay);
        return;
      }
      this.placeProblem = (result.stderr ?? "").replace(/^workflow: /, "").trim() || "it didn't move";
      cx.notify();
    });
  }

  placePopup(t) {
    const field = v_flex()
      .gap(6)
      .child(input(this.placeState, t, { height: 30 }))
      .when(this.placeProblem != null, (el) => el.child(div().text_size(TEXT.sm).text_color(t.blocked).child(this.placeProblem)));
    if (this.role === "folder")
      return v_flex()
        .id("workflows-folder-popup")
        .size_full()
        .p(16)
        .gap(10)
        .child(div().text_size(TEXT.title).font_semibold().text_color(t.foreground).child("New folder"))
        .child(field)
        .child(div().flex_1())
        .child(
          h_flex()
            .justify_end()
            .gap(8)
            .child(button("workflows-folder-cancel", { label: "Cancel", variant: "ghost", onClick: () => closeOverlay(this.overlay) }, t))
            .child(button("workflows-folder-make", { label: "Make it", icon: "folder-plus", variant: "primary", loading: this.placing, onClick: (cx) => this.place(cx) }, t)),
        );
    return v_flex()
      .id("workflows-move-popup")
      .size_full()
      .p(6)
      .gap(2)
      .children(moveTargets(this.key ?? "", this.folders).map((target) => menuItem(`workflows-move-${target.id}`, { icon: target.icon, label: target.label, onClick: (cx) => this.place(cx, target.id) }, t)))
      .when(!this.asking, (el) => el.child(menuItem("workflows-move-new", { icon: "folder-plus", label: "Move to a new folder…", onClick: (cx) => { this.asking = true; this.placeState.focus(); cx.notify(); } }, t)))
      .when(this.asking, (el) => el.child(div().px(4).child(field)));
  }

  initRun(own) {
    this.workflow = own.workflow ?? null;
    this.title = own.title ?? this.workflow;
    this.from = own.from ?? null;
    this.worktree = own.worktree ?? null;
    this.only = own.only ?? null;
    this.file = own.file ?? null;
    this.trust = own.trust ?? null;
    this.inputs = Array.isArray(own.inputs) ? own.inputs : [];
    this.values = Object.fromEntries(this.inputs.map((one) => [one.name, one.value ?? ""]));
    this.states = {};
    for (const one of this.inputs) {
      const state = InputState.new({ value: one.value ?? "", placeholder: one.label });
      state.on("change", (_e, cx) => {
        this.values[one.name] = state.value();
        cx.notify();
      });
      this.states[one.name] = state;
    }
    const shown = focused()?.space;
    const local = (spaces() ?? []).filter((space) => !space.machine);
    this.space = local.some((space) => space.id === shown) ? shown : (local[0]?.id ?? null);
    this.starting = false;
    this.failure = null;
  }

  startRun(cx) {
    if (this.starting || !this.space || missingInputs(this.inputs, this.values).length) return;
    this.starting = true;
    this.failure = null;
    cx.notify();
    cx.spawn(async (cx) => {
      if (this.trust) {
        const trusted = await this.command(["trust", "--file", this.file]).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        if (trusted.code !== 0) {
          this.starting = false;
          this.failure = (trusted.stderr ?? "").replace(/^workflow: /, "").trim() || "it couldn't be trusted";
          cx.notify();
          return;
        }
      }
      const result = await this.command(runArgs(this.workflow, this.inputs, this.values, this.space, { from: this.from, only: this.only, file: this.file })).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
      this.starting = false;
      if (result.code === 0) {
        setView({ workflow: this.workflow, run: "newest" });
        closeOverlay(this.overlay);
        return;
      }
      this.failure = (result.stderr ?? "").replace(/^workflow: /, "").trim() || "the run did not start";
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    if (this.role === "run") return this.runPopup(t);
    if (this.role === "move" || this.role === "folder") return this.placePopup(t);
    if (this.role === "new") return this.newPopup(t);
    this.follows(cx);
    if (this.role === "switcher") return this.switcher(t);
    if (this.role === "body") {
      const body = this.body(t);
      this.animate(cx);
      return body;
    }
    if (this.role === "bar") return this.band(t);
    return this.body(t);
  }

  band(t) {
    const item = this.item();
    const name = item?.name ?? null;
    const chosen = name ? this.chosenRun(name) : null;
    const live = liveRuns(terminals());
    const status = runStatus(chosen, live, Date.now());
    const pillState = pillOf(chosen, status);
    const actions = runActions(status);
    const action = actions[0];
    const actionLook = {
      stop: { label: "Stop", icon: "circle-x" },
      resume: { label: "Resume", icon: "play" },
      retry: { label: "Retry", icon: "rotate-cw" },
    }[action];
    const removable = chosen?.worktree && !chosen.worktree.removed && FINAL.includes(chosen.status);
    const pillActions = [
      actionLook ? { ...actionLook, loading: this.busy === action, onClick: (cx) => this.act(action, [action, chosen.id], cx) } : null,
      removable ? { key: "cleanup", label: "Remove worktree", icon: "git-branch", variant: "danger", loading: this.busy === "cleanup", onClick: (cx) => this.act("cleanup", ["cleanup", chosen.id], cx, { title: "The worktree stays" }) } : null,
    ];
    const drawer = Boolean(viewState().drawer);
    return h_flex()
      .id("workflows-bar")
      .size_full()
      .min_w(0)
      .pl(12)
      .pr(2)
      .gap(10)
      .items_center()
      .child(viewTile("route", t))
      .child(pill("workflows-switch", { icon: "list", label: `All workflows · ${this.workflows.length}`, chevron: true, tooltip: "Workflows", onClick: () => this.openSwitcher() }, t))
      .when(item != null, (el) => el.child(this.titleField(item, t)))
      .when(pillState != null, (el) =>
        el
          .child(
            runPill(
              "workflows-pill",
              {
                status: pillState.status,
                number: chosen.number,
                at: pillState.at,
                onAt: pillState.step ? () => setView({ focus: pillState.step, focusAt: Date.now() }) : null,
                actions: pillActions,
              },
              t,
            ),
          )
          .when(live.has(chosen.id) && chosen.runner != null, (row) => row.child(iconButton("workflows-runner", { icon: "terminal", tooltip: "The run's tab", stop: true, onClick: () => run("pane.focus", { terminal: chosen.runner }) }, t)))
          .child(iconButton("workflows-hide-run", { icon: "x", tooltip: "Hide this run", stop: true, onClick: () => setView({ run: null }) }, t)),
      )
      .child(div().flex_1())
      .when(item != null, (el) =>
        el
          .child(button("workflows-agent-edit", { label: item.workflow ? "Edit with an agent" : "Fix with an agent", icon: "bot", variant: "ghost", size: "sm", stop: true, onClick: () => this.editWithAgent(item.name) }, t))
          .child(button("workflows-runs", { label: "Runs", icon: "activity", variant: drawer ? "tinted" : "ghost", size: "sm", stop: true, onClick: () => setView({ drawer: !drawer }) }, t))
          .child(button("workflows-run", { label: "Run workflow", icon: "play", variant: "primary", size: "sm", disabled: !item.workflow || item.problems.length > 0, stop: true, onClick: () => this.openRunPopup(item) }, t)),
      )
      .when(item == null && this.paths != null, (el) => el.child(pill("workflows-new", { icon: "plus", label: "New workflow", tooltip: "Blank, or from a template", onClick: (cx) => this.createBlank(cx) }, t)));
  }

  titleField(item, t) {
    const title = item.workflow?.title ?? item.name;
    if (this.titleState && this.titleFor === item.name) return div().w(260).flex_none().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(input(this.titleState, t, { height: 28 }));
    return div()
      .id("workflows-title")
      .min_w(0)
      .max_w(320)
      .truncate()
      .text_size(17)
      .font_semibold()
      .text_color(t.foreground)
      .when(item.workflow != null, (el) => el.hover((s) => s.text_color(t.accent)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.startTitle(item, cx)))
      .child(title);
  }

  startTitle(item, cx) {
    this.titleFor = item.name;
    this.titleState?.release();
    this.titleState = InputState.new({ value: item.workflow?.title ?? item.name, placeholder: "Workflow name" });
    const done = (cx) => this.finishTitle(cx);
    this.titleState.on("submit", (_e, cx) => done(cx));
    this.titleState.on("blur", (_e, cx) => done(cx));
    this.titleState.focus();
    cx.notify();
  }

  finishTitle(cx) {
    const state = this.titleState;
    const name = this.titleFor;
    if (!state) return;
    const title = state.value().trim();
    this.titleState = null;
    this.titleFor = null;
    state.release();
    cx.notify();
    if (!title || !this.paths) return;
    cx.spawn(async (cx) => {
      const path = this.fileOf(name);
      try {
        const text = await readTextFile(path);
        const value = JSON.parse(text);
        if (value.title === title) return;
        await writeTextFile(path, serialize({ ...value, title }), text);
      } catch (error) {
        notify({ title: "Workflows", body: `Could not rename it: ${error?.message ?? error}`, level: "error" });
      }
      cx.notify();
    });
  }

  switcher(t) {
    const selected = this.selectedName();
    const live = liveRuns(terminals());
    const now = Date.now();
    const row = (item) => {
      const status = runStatus(this.runs[item.name]?.[0] ?? null, live, now);
      const steps = item.workflow?.nodes.length ?? 0;
      return div()
        .id(`workflows-row-${item.name}`)
        .when(!item.repo, (el) =>
          el.on_mouse_down("right", (event, cx) => {
            cx.stop_propagation();
            this.openMove(item, event);
          }),
        )
        .child(
          menuItem(
            `workflows-pick-${item.name}`,
            {
              icon: item.workflow && !item.problems.length ? "route" : "exclamation",
              dot: status ? toneColor(RUN_LOOK[status].tone, t) : undefined,
              label: item.workflow?.title ?? item.name,
              description: item.workflow ? [`${steps} ${steps === 1 ? "step" : "steps"}`, status ? RUN_LOOK[status].label : null, item.repo ? "from the repository" : null].filter(Boolean).join(" · ") : item.problems[0],
              selected: item.name === selected,
              danger: !item.workflow,
              onClick: () => {
                setView({ workflow: item.name, run: "newest" });
                closeOverlay(this.overlay);
              },
            },
            t,
          ),
        );
    };
    const rows = switcherGroups(this.workflows, this.folders ?? []).flatMap((group) => [
      group.label ? menuHead(group.label, { icon: group.icon }, t) : null,
      ...group.items.map(row),
      group.label && !group.items.length ? div().px(30).pb(4).text_size(TEXT.md).text_color(t.dim).child("empty") : null,
    ]).filter(Boolean);
    return v_flex()
      .id("workflows-switcher")
      .size_full()
      .p(6)
      .gap(2)
      .child(v_flex().id("workflows-switcher-rows").max_h(SWITCHER.max * SWITCHER.row).overflow_y_scrollbar().gap(1).children(rows))
      .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
      .child(menuItem("workflows-switcher-blank", { icon: "plus", label: "New workflow", description: "blank, or from a template", onClick: (cx) => this.createBlank(cx) }, t))
      .child(
        menuItem(
          "workflows-switcher-folder",
          {
            icon: "folder-plus",
            label: "New folder",
            onClick: () => {
              closeOverlay(this.overlay);
              this.openNewFolder();
            },
          },
          t,
        ),
      )
      .child(
        menuItem(
          "workflows-switcher-agent",
          {
            icon: "bot",
            label: "Write one with an agent",
            onClick: () => {
              this.author();
              closeOverlay(this.overlay);
            },
          },
          t,
        ),
      );
  }

  body(t) {
    const empty = (id, state) => viewCard(id, t).size_full().child(emptyState(state, t));
    if (this.problem) return empty("workflows-problem", { icon: "exclamation", title: "Workflows can't start", detail: this.problem });
    if (!this.paths) return viewCard("workflows-loading", t).size_full();
    if (!this.workflows.length) {
      const action = h_flex()
        .gap(8)
        .child(button("workflows-empty-blank", { label: "New workflow", icon: "plus", variant: "primary", onClick: (cx) => this.createBlank(cx) }, t))
        .child(button("workflows-empty-agent", { label: "Write one with an agent", icon: "bot", onClick: () => this.author() }, t));
      return empty("workflows-empty", { icon: "route", title: "No workflows yet", detail: `Start a blank one, have an agent write it, or put a file in ${this.paths.workflows}.`, action });
    }
    const item = this.item();
    if (!item?.workflow || !this.doc) {
      const action = button("workflows-fix", { label: "Fix with an agent", icon: "bot", onClick: () => this.editWithAgent(item?.name) }, t);
      return empty("workflows-broken", { icon: "exclamation", title: `${item?.name ?? "This"}.json can't be drawn`, detail: item?.problems[0] ?? "", action });
    }
    return this.board(item, t);
  }

  scene(item) {
    const workflow = this.preview?.workflow ?? this.doc.workflow;
    const name = item.name;
    const list = this.runs[name] ?? [];
    const chosen = this.chosenRun(name);
    const live = liveRuns(terminals());
    const now = Date.now();
    const status = runStatus(chosen, live, now);
    const views = viewsOf(workflow, chosen, status);
    const strip = this.sel.node && !this.preview ? historyFor({ workflow, name, runs: list, id: this.sel.node, pick: this.history, shown: chosen?.id ?? null, live, now }) : null;
    const heights = heightsOf(workflow, views, strip);
    let places = placesOf(workflow, heights);
    const box = bounds(workflow.nodes, places, heights);
    if (this.memo?.workflow !== workflow) this.memo = { workflow, ...checked(workflow), graph: graphOf(workflow) };
    if (!this.camera && this.viewport.width) this.camera = this.cameras[name] ?? fit(box, this.viewport);
    let camera = this.camera ?? { x: 64, y: 64, z: 1 };
    if (this.glide) {
      const p = (now - this.glide.start) / GLIDE_MS;
      if (p >= 1) this.glide = null;
      else camera = lerpCamera(this.glide.from, camera, ease(p));
    }
    if (this.tidying) {
      const p = (now - this.tidying.start) / TIDY_MS;
      if (p >= 1 || this.tidying.workflow !== workflow) this.tidying = null;
      else places = lerpPlaces(this.tidying.from, places, ease(p));
    }
    return { name, workflow, run: chosen, status, views, heights, places, box, camera, viewport: this.viewport, now, runs: list, live, history: strip, problems: this.memo.problems, warnings: this.memo.warnings, valid: !this.memo.problems.length && !item.problems.length };
  }

  board(item, t) {
    const scene = this.scene(item);
    this.lastScene = scene;
    const focus = viewState();
    if (focus.focusAt != null && focus.focusAt !== this.seenFocus) {
      this.seenFocus = focus.focusAt;
      if (scene.places[focus.focus]) this.centerOn(focus.focus, scene);
    }
    const edges = edgesLayer(this, scene, t);
    this.routes = edges.routes;
    this.comets = edges.comets > 0;
    return viewCard("workflows-canvas", t)
      .relative()
      .size_full()
      .overflow_hidden()
      .when(this.handle != null, (el) => el.track_focus(this.handle))
      .when(this.tool === "hand" || this.spaceHeld || this.pan != null, (el) => (this.pan ? el.cursor_grabbing() : el.cursor_grab()))
      .on_size_change((size, cx) => this.resized(size, cx))
      .on_mouse_down("left", (event, cx) => this.pressCanvas(event, cx))
      .on_mouse_down("middle", (event, cx) => this.pressPan(event, cx))
      .on_window_mouse_move((event, cx) => this.moved(event, cx))
      .on_window_mouse_up("left", (event, cx) => this.released(event, cx))
      .on_window_mouse_up("middle", (event, cx) => this.released(event, cx))
      .on_key_up((event, cx) => {
        if (event.key === "space" && this.spaceHeld) {
          this.spaceHeld = false;
          cx.notify();
        }
      })
      .on_scroll_wheel((event, cx) => this.wheel(event, cx))
      .on_pinch((event, cx) => this.pinch(event, cx))
      .on_key_down((event, cx) => this.key(event, cx))
      .children(
        [
          gridLayer(scene.viewport, scene.camera, t),
          ...groupLayer(this, scene, t),
          ...shapeLayer(this, scene, t),
          ...edges.paths,
          ...edges.badges,
          ...noteLayer(this, scene, t),
          ...nodeLayer(this, scene, t),
          ...portLayer(this, scene, t),
          ...overLayer(this, scene, t),
          toolbarLayer(this, scene, t),
          noticesLayer(this, scene, t),
          ...barsLayer(this, scene, t),
          drawerLayer(this, scene, t),
          menuLayer(this, scene, t),
        ].filter(Boolean),
      );
  }

  selection() {
    return viewState();
  }

  statusOf(one, scene) {
    return runStatus(one, scene.live, scene.now);
  }

  spaceName(id) {
    return (spaces() ?? []).find((entry) => entry.id === id)?.name ?? "";
  }

  chooseRun(id) {
    setView({ run: id });
  }

  toggleDrawer() {
    setView({ drawer: !viewState().drawer });
  }

  openDoc() {
    const item = this.item();
    const name = item?.name ?? null;
    if (this.doc && this.doc.name === name) return this.reconcile(item);
    if (this.doc?.dirty) this.write(this.doc).catch(() => {});
    this.releaseFields();
    this.select();
    this.menu = null;
    this.renaming = null;
    this.pull = null;
    this.drag = null;
    this.saveError = null;
    this.memo = null;
    if (this.doc) this.cameras[this.doc.name] = this.camera;
    this.camera = name ? (this.cameras[name] ?? null) : null;
    this.doc = item?.workflow ? { name, file: item.file, base: item.text, workflow: this.placed(item.workflow), history: history(), dirty: false, saving: false, conflict: null } : null;
    this.preview = null;
    this.versions = null;
    if (this.doc) {
      this.versionedAt[name] = Date.now();
      this.keepVersion("opened");
    }
    this.syncFields();
  }

  versionArgs(why) {
    const doc = this.doc;
    return doc ? ["version", doc.name, "--why", why, ...(doc.file ? ["--file", doc.file] : [])] : null;
  }

  keepVersion(why) {
    const args = this.versionArgs(why);
    if (!args || checking() || !this.bun) return Promise.resolve();
    return this.command(args).catch(() => null);
  }

  async loadVersions(cx) {
    if (!this.doc) return;
    const result = await this.command(["versions", this.doc.name, "--json"]).catch(() => null);
    try {
      this.versions = JSON.parse(result?.stdout ?? "[]");
    } catch {
      this.versions = [];
    }
    cx.notify();
  }

  pickDrawerTab(tab, cx) {
    this.drawerTab = tab;
    if (tab === "versions") cx.spawn(async (cx) => this.loadVersions(cx));
    else this.preview = null;
    cx.notify();
  }

  showVersion(version, cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(version.file).catch(() => null);
      let body = null;
      try {
        body = JSON.parse(text ?? "").text;
      } catch {
        body = null;
      }
      const item = body ? itemOf(this.doc?.name ?? "", body) : null;
      if (!item?.workflow) {
        notify({ title: "Workflows", body: "That version can't be drawn.", level: "error" });
        return;
      }
      this.preview = { at: version.at, why: version.why, workflow: this.placed(item.workflow) };
      this.select();
      this.menu = null;
      cx.notify();
    });
  }

  backFromVersion(cx) {
    this.preview = null;
    cx.notify();
  }

  restoreVersion(cx) {
    const preview = this.preview;
    if (!preview || !this.doc || this.busy) return;
    this.busy = "restore";
    cx.notify();
    cx.spawn(async (cx) => {
      if (this.doc.dirty) await this.save(cx);
      await this.keepVersion("before restore");
      this.busy = null;
      this.preview = null;
      this.commit(JSON.parse(JSON.stringify(preview.workflow)), cx);
      await this.save(cx);
      await this.loadVersions(cx);
    });
  }

  placed(workflow) {
    const copy = JSON.parse(JSON.stringify(workflow));
    if (copy.nodes.every((node) => Array.isArray(node.at))) return copy;
    const places = tidy(copy, heightsOf(copy, {}));
    const missing = Object.fromEntries(copy.nodes.filter((node) => !Array.isArray(node.at)).map((node) => [node.id, places[node.id]]));
    return placeAll(copy, missing);
  }

  reconcile(item) {
    const doc = this.doc;
    if (!item?.workflow) {
      if (item && item.text !== doc.base && !doc.saving) this.saveError = `The file can't be read now: ${item.problems[0]}`;
      return;
    }
    if (doc.saving || item.text === doc.base) return;
    if (serialize(doc.workflow) === item.text) {
      doc.base = item.text;
      doc.dirty = false;
      return;
    }
    if (doc.dirty) {
      doc.conflict = item.text;
      return;
    }
    doc.history = record(doc.history, doc.workflow);
    doc.workflow = this.placed(item.workflow);
    doc.base = item.text;
    this.saveError = null;
    this.keepVersion("outside change");
    this.syncFields();
  }

  keepMine(cx) {
    const doc = this.doc;
    if (!doc?.conflict) return;
    doc.base = doc.conflict;
    doc.conflict = null;
    this.save(cx);
    cx.notify();
  }

  takeFile(cx) {
    const doc = this.doc;
    if (!doc?.conflict) return;
    const item = itemOf(doc.name, doc.conflict);
    doc.conflict = null;
    if (!item.workflow) return;
    doc.history = record(doc.history, doc.workflow);
    doc.workflow = this.placed(item.workflow);
    doc.base = item.text;
    doc.dirty = false;
    this.syncFields();
    cx.notify();
  }

  field(id, field) {
    return this.fields.get(`${id}:${field}`) ?? null;
  }

  wanted() {
    const keys = new Map();
    for (const node of this.doc?.workflow.nodes ?? []) for (const field of fieldsOf(node, this.doc.workflow)) keys.set(`${node.id}:${field}`, { node, field });
    return keys;
  }

  syncFields() {
    if (checking()) return;
    const wanted = this.wanted();
    for (const [key, state] of this.fields) {
      if (wanted.has(key)) continue;
      state.release();
      this.fields.delete(key);
      if (this.typing === key) this.typing = null;
    }
    for (const [key, { node, field }] of wanted) {
      const existing = this.fields.get(key);
      if (existing) {
        if (!same(field, existing.value(), node, this.doc.workflow)) this.fill(existing, field, fieldValue(node, field, this.doc.workflow));
        continue;
      }
      const input = field.startsWith("input.") ? this.doc?.workflow.inputs?.[field.slice(6)] : null;
      const options = { value: fieldValue(node, field, this.doc.workflow), placeholder: input ? (input.label ?? field.slice(6)) : (PLACEHOLDERS[field] ?? "") };
      const state = AREAS[field] ? TextareaState.new({ ...options, rows: AREAS[field] }) : InputState.new(options);
      const id = node.id;
      if (CHIP_FIELDS.includes(field)) {
        this.fill(state, field, options.value);
        state.on("submit", (_e, cx) => this.submitRef(id, field, cx));
      }
      state.on("change", (_e, cx) => {
        if (CHIP_FIELDS.includes(field)) this.chipsChanged(id, field, state, cx);
        this.typed(id, field, state.value(), cx);
      });
      state.on("focus", (_e, cx) => {
        this.typing = key;
        if (this.sel.node !== id) this.select([id]);
        cx.notify();
      });
      state.on("blur", (_e, cx) => {
        if (this.typing === key) this.typing = null;
        cx.notify();
      });
      this.fields.set(key, state);
    }
  }

  fill(state, field, value) {
    const tokens = CHIP_FIELDS.includes(field) ? tokensOf(value) : [];
    state.set_value(tokens.length ? { text: value ?? "", tokens } : (value ?? ""));
  }

  refMenuFor(id, field) {
    return this.menu?.kind === "ref" && this.menu.node === id && this.menu.field === field ? this.menu : null;
  }

  chipsChanged(id, field, state, cx) {
    if (typeof state.content !== "function") return;
    const cursor = state.selected_range?.().start ?? state.value().length;
    const loose = untokened(state.content());
    for (const span of [...loose].reverse()) state.replace_range_with_token(span.range, span.token);
    if (loose.length) state.set_selected_range({ start: cursor, end: cursor });
    const text = state.value();
    const open = this.refMenuFor(id, field);
    if (open && AREAS[field] && text.length === open.text.length + 1 && text[cursor - 1] === "\n" && text.slice(0, cursor - 1) + text.slice(cursor) === open.text) {
      state.set_selected_range({ start: cursor - 1, end: cursor });
      state.replace("");
      this.pickRef(this.refChoice(), cx);
      return;
    }
    const query = refQuery(text, cursor);
    if (query) this.menu = { kind: "ref", node: id, field, start: query.start, query: query.query, text, index: open && open.query === query.query ? open.index : 0 };
    else if (open) this.menu = null;
  }

  refChoice() {
    const menu = this.menu;
    if (menu?.kind !== "ref" || !this.doc) return null;
    const refs = shownRefs(this.doc.workflow, menu.node, menu.query);
    return refs[Math.min(menu.index, refs.length - 1)]?.ref ?? null;
  }

  submitRef(id, field, cx) {
    if (this.refMenuFor(id, field)) this.pickRef(this.refChoice(), cx);
  }

  moveRef(delta, cx) {
    const menu = this.menu;
    const count = shownRefs(this.doc.workflow, menu.node, menu.query).length;
    if (!count) return;
    this.menu = { ...menu, index: (menu.index + delta + count) % count };
    cx.notify();
  }

  pickRef(ref, cx) {
    const menu = this.menu;
    if (menu?.kind !== "ref") return;
    this.menu = null;
    const state = this.field(menu.node, menu.field);
    if (ref && state) {
      state.replace_range_with_token({ start: menu.start, end: menu.start + 2 + menu.query.length }, { id: `ref-${menu.start}`, text: `{{${ref}}}`, label: ref });
      state.focus();
      this.typed(menu.node, menu.field, state.value(), cx);
    }
    cx.notify();
  }

  chipProblem(id, ref) {
    const workflow = this.lastScene?.workflow ?? this.doc?.workflow;
    if (!workflow) return null;
    const graph = this.memo?.workflow === workflow ? this.memo.graph : graphOf(workflow);
    return chipProblem(workflow, graph, id, ref);
  }

  releaseFields() {
    for (const state of this.fields.values()) state.release();
    this.fields.clear();
    this.typing = null;
  }

  typed(id, field, value, cx) {
    const node = this.doc?.workflow.nodes.find((one) => one.id === id);
    if (!node || same(field, value, node, this.doc.workflow)) return;
    if (field === "worktree") {
      this.commit(setWorktree(this.doc.workflow, value), cx, { key: `${id}:${field}`, structural: false });
      return;
    }
    this.commit(setField(this.doc.workflow, id, field, value), cx, { key: `${id}:${field}`, structural: false });
  }

  commit(next, cx, { key = null, structural = true } = {}) {
    const doc = this.doc;
    if (this.preview) return;
    if (!doc || next === doc.workflow) return;
    if (doc.workflow.locked && next.locked) return;
    doc.history = record(doc.history, doc.workflow, key);
    doc.workflow = next;
    doc.dirty = true;
    if (structural) this.syncFields();
    this.schedule(cx);
    cx.notify();
  }

  schedule(cx) {
    this.saveTask?.cancel();
    this.saveTask = cx.timer.after(SAVE_MS, (cx) => this.save(cx));
  }

  async write(doc) {
    const text = serialize(doc.workflow);
    if (text === doc.base) {
      doc.dirty = false;
      return;
    }
    doc.saving = true;
    try {
      await writeTextFile(doc.file ?? this.fileOf(doc.name), text, doc.base);
      doc.base = text;
      const item = this.workflows.find((one) => one.name === doc.name);
      if (item?.repo && item.trusted) this.command(["trust", "--file", item.file]).catch(() => null);
      if (Date.now() - (this.versionedAt[doc.name] ?? 0) >= VERSION_MS) {
        this.versionedAt[doc.name] = Date.now();
        this.keepVersion("you");
      }
      doc.dirty = serialize(doc.workflow) !== text;
    } finally {
      doc.saving = false;
    }
  }

  async save(cx) {
    const doc = this.doc;
    if (!doc?.dirty || doc.saving || doc.conflict) return;
    this.saveTask = null;
    try {
      await this.write(doc);
      this.saveError = null;
      if (doc.dirty) this.schedule(cx);
    } catch (error) {
      const now = await readTextFile(doc.file ?? this.fileOf(doc.name)).catch(() => null);
      if (now != null && now !== doc.base) doc.conflict = now;
      else this.saveError = `Could not save ${doc.name}.json: ${error?.message ?? error}`;
    }
    cx.notify();
  }

  undo(cx) {
    const doc = this.doc;
    const back = doc && undo(doc.history, doc.workflow);
    if (!back) return;
    doc.history = back.state;
    doc.workflow = back.workflow;
    this.afterHistory(cx);
  }

  redo(cx) {
    const doc = this.doc;
    const next = doc && redo(doc.history, doc.workflow);
    if (!next) return;
    doc.history = next.state;
    doc.workflow = next.workflow;
    this.afterHistory(cx);
  }

  afterHistory(cx) {
    const ids = new Set(this.doc.workflow.nodes.map((node) => node.id));
    const notes = new Set((this.doc.workflow.notes ?? []).map((note) => note.id));
    this.select(this.sel.nodes.filter((id) => ids.has(id)), this.sel.edge != null && this.doc.workflow.edges[this.sel.edge] ? this.sel.edge : null, this.sel.notes.filter((id) => notes.has(id)));
    this.doc.dirty = true;
    this.syncFields();
    this.schedule(cx);
    cx.notify();
  }

  resized(size, cx) {
    const z = zoomOf();
    this.viewport = { width: size.width / z, height: size.height / z };
    if (!this.camera && this.lastScene) this.camera = this.cameras[this.lastScene.name] ?? fit(this.lastScene.box, this.viewport);
    cx.notify();
  }

  local(event) {
    if (event.bounds && !this.origin) this.origin = { x: event.bounds.x, y: event.bounds.y };
    const z = zoomOf();
    const origin = this.origin ?? { x: 0, y: 0 };
    return { x: (event.position.x - origin.x) / z, y: (event.position.y - origin.y) / z };
  }

  remember() {
    if (this.doc) this.cameras[this.doc.name] = this.camera;
  }

  animate(cx) {
    const ms = this.glide || this.tidying ? FRAME_MS : this.comets ? COMET_MS : null;
    if (ms === this.tickMs) return;
    this.ticker?.cancel?.();
    this.ticker = null;
    this.tickMs = ms;
    if (ms) this.ticker = cx.timer.every(ms, (cx) => window()?.visible !== false && cx.notify());
  }

  glideTo(camera, cx = null) {
    const from = this.lastScene?.camera ?? this.camera ?? camera;
    this.camera = camera;
    this.remember();
    this.glide = { from, start: Date.now() };
    cx?.notify();
  }

  setCamera(camera, cx) {
    this.camera = camera;
    this.remember();
    cx.notify();
  }

  pressCanvas(event, cx) {
    if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
    this.handle?.focus();
    const point = this.local(event);
    if (this.menu) {
      this.closeMenu(cx);
      return;
    }
    if (this.renaming) this.finishRename(cx);
    const camera = this.camera ?? this.lastScene?.camera;
    if (!camera) return;
    if (event.click_count >= 2 && this.tool === "select") {
      this.openMenu({ kind: "add", at: point }, cx);
      return;
    }
    const hit = this.tool === "select" && this.routes ? hitEdge(this.routes, toWorld(point, camera), camera.z) : null;
    if (hit != null) {
      this.selectEdge(hit, cx);
      return;
    }
    const world = toWorld(point, camera);
    if (this.tool === "hand" || this.spaceHeld) {
      this.select();
      this.pan = { from: point, camera, button: "left" };
    } else if ((this.tool === "note" || this.tool === "text") && !this.isLocked()) {
      const id = this.makeNote(this.tool, world, {}, cx);
      this.tool = "select";
      if (id) this.editNote(id, cx);
    } else if (this.tool === "rect" && !this.isLocked()) {
      this.select();
      this.shape = { from: world, to: world };
    } else if (this.tool === "pen" && !this.isLocked()) {
      this.select();
      this.ink = { points: [[world.x, world.y]] };
    } else {
      const add = Boolean(event.modifiers?.shift);
      if (!add) this.select();
      this.marquee = { from: point, to: point, base: add ? [...this.sel.nodes] : [], baseNotes: add ? [...this.sel.notes] : [] };
    }
    cx.notify();
  }

  pressPan(event, cx) {
    if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
    const camera = this.camera ?? this.lastScene?.camera;
    if (!camera) return;
    this.pan = { from: this.local(event), camera, button: "middle" };
    cx.notify();
  }

  select(nodes = [], edge = null, notes = []) {
    this.sel = { node: nodes.length === 1 && !notes.length ? nodes[0] : null, edge, nodes, notes };
    if (this.history && this.history.node !== this.sel.node) this.history = null;
  }

  openResult(path) {
    if (!path) return;
    if (/\.(md|markdown|mdx)$/i.test(path)) openMarkdown(path);
    else exec("open", [path]).catch(() => exec("xdg-open", [path]).catch(() => {}));
  }

  pickHistory(id, run, cx) {
    const name = this.lastScene?.name ?? null;
    this.history = run === (this.lastScene?.run?.id ?? null) ? null : { name, node: id, run };
    cx.notify();
  }

  backToLatest(cx) {
    this.history = null;
    cx.notify();
  }

  historySettings(id) {
    const past = this.lastScene?.history?.node === id ? this.lastScene.history.picked?.node : null;
    const node = this.doc?.workflow?.nodes?.find((one) => one.id === id);
    if (!past || !node || this.isLocked()) return null;
    return sameSettings(past, node) ? null : settingsOf(past);
  }

  useSettings(id, cx) {
    const settings = this.historySettings(id);
    if (settings) this.commit(replaceSettings(this.doc.workflow, id, settings), cx);
  }

  selected() {
    return [...this.sel.nodes, ...this.sel.notes];
  }

  splitIds(ids) {
    const notes = new Set((this.doc.workflow.notes ?? []).map((note) => note.id));
    return { nodes: ids.filter((id) => !notes.has(id)), notes: ids.filter((id) => notes.has(id)) };
  }

  noteOffset(id) {
    return this.drag?.moved && this.drag.notes.includes(id) ? this.drag.delta : null;
  }

  pressNote(id, event, cx) {
    this.handle?.focus();
    const point = this.local(event);
    this.menu = null;
    if (this.renaming) this.finishRename(cx);
    if (this.tool === "hand" || this.spaceHeld) {
      this.pan = { from: point, camera: this.camera ?? this.lastScene.camera, button: "left" };
      return;
    }
    if (event.modifiers?.shift) {
      this.select(this.sel.nodes, null, this.sel.notes.includes(id) ? this.sel.notes.filter((one) => one !== id) : [...this.sel.notes, id]);
      cx.notify();
      return;
    }
    const note = (this.doc.workflow.notes ?? []).find((one) => one.id === id);
    if (event.click_count >= 2 && !this.isLocked() && (note?.kind === "note" || note?.kind === "text")) {
      this.select([], null, [id]);
      this.editNote(id, cx);
      return;
    }
    const many = this.selected().length > 1 && this.sel.notes.includes(id);
    if (!many) this.select([], null, [id]);
    if (!this.isLocked()) this.startDrag(null, this.sel.nodes, point, this.sel.notes);
    cx.notify();
  }

  editNote(id, cx) {
    const note = (this.doc.workflow.notes ?? []).find((one) => one.id === id);
    if (!note || this.isLocked()) return;
    this.editingNote = id;
    this.noteState.set_value(note.text ?? "");
    this.noteState.focus();
    cx.notify();
  }

  finishNote(cx) {
    const id = this.editingNote;
    if (!id) return;
    this.editingNote = null;
    this.typing = null;
    const note = (this.doc.workflow.notes ?? []).find((one) => one.id === id);
    const text = this.noteState.value();
    if (note && text !== (note.text ?? "")) this.commit(setNote(this.doc.workflow, id, { text }), cx);
    this.handle?.focus();
    cx.notify();
  }

  toneNotes(tone, cx) {
    if (this.isLocked()) return;
    let next = this.doc.workflow;
    for (const id of this.sel.notes) next = setNote(next, id, { tone });
    this.commit(next, cx);
  }

  makeNote(kind, world, extra, cx) {
    if (this.isLocked()) return null;
    const made = addNote(this.doc.workflow, kind, world, extra);
    this.commit(made.workflow, cx);
    this.select([], null, [made.id]);
    return made.id;
  }

  isLocked() {
    return Boolean(this.doc?.workflow.locked) && !this.preview;
  }

  toggleLock(cx) {
    if (!this.doc || this.preview) return;
    this.commit(setLocked(this.doc.workflow, !this.doc.workflow.locked), cx);
  }

  selectAll(cx) {
    this.select(
      this.doc.workflow.nodes.map((node) => node.id),
      null,
      (this.doc.workflow.notes ?? []).map((note) => note.id),
    );
    cx.notify();
  }

  group(cx) {
    if (this.isLocked() || !this.selected().length) return;
    const made = groupNodes(this.doc.workflow, this.selected());
    if (made.id) this.commit(made.workflow, cx);
  }

  ungroup(cx) {
    if (this.isLocked()) return;
    const next = ungroupNodes(this.doc.workflow, this.selected());
    if ((next.groups ?? []).length !== (this.doc.workflow.groups ?? []).length) this.commit(next, cx);
  }

  toggleGroup(cx) {
    const groups = this.doc.workflow.groups ?? [];
    const grouped = this.selected().length > 0 && this.selected().every((id) => groups.some((group) => group.nodes.includes(id)));
    if (grouped) this.ungroup(cx);
    else this.group(cx);
  }

  align(how, cx) {
    this.menu = null;
    if (this.isLocked() || this.sel.nodes.length < 2) return;
    const scene = this.lastScene;
    this.commit(alignNodes(this.doc.workflow, this.sel.nodes, how, boxesOf(scene.workflow.nodes, scene.places, scene.heights)), cx);
  }

  pressGroup(id, event, cx) {
    this.handle?.focus();
    const group = (this.doc.workflow.groups ?? []).find((one) => one.id === id);
    if (!group) return;
    this.menu = null;
    if (event.click_count >= 2 && !this.isLocked()) {
      this.renamingGroup = id;
      this.groupState.set_value(group.title ?? "");
      this.groupState.focus();
      cx.notify();
      return;
    }
    const parts = this.splitIds(group.nodes);
    this.select(parts.nodes, null, parts.notes);
    if (!this.isLocked()) this.startDrag(parts.nodes[0] ?? null, parts.nodes, this.local(event), parts.notes);
    cx.notify();
  }

  finishGroupRename(cx) {
    const id = this.renamingGroup;
    if (!id) return;
    this.renamingGroup = null;
    this.commit(renameGroup(this.doc.workflow, id, this.groupState.value()), cx);
    this.handle?.focus();
    cx.notify();
  }

  startDrag(id, ids, point, notes = []) {
    const places = this.lastScene.places;
    this.drag = { id, ids, notes, from: Object.fromEntries(ids.filter((one) => places[one]).map((one) => [one, places[one]])), pointer: point, delta: { x: 0, y: 0 }, exact: {}, moved: false };
  }

  selectEdge(index, cx) {
    this.handle?.focus();
    this.select([], index);
    this.menu = null;
    cx.notify();
  }

  pressNode(id, event, cx) {
    this.handle?.focus();
    const point = this.local(event);
    if (this.menu) this.menu = null;
    if (this.tool === "hand" || this.spaceHeld) {
      this.pan = { from: point, camera: this.camera ?? this.lastScene.camera, button: "left" };
      return;
    }
    if (event.modifiers?.shift) {
      this.select(this.sel.nodes.includes(id) ? this.sel.nodes.filter((one) => one !== id) : [...this.sel.nodes, id]);
      cx.notify();
      return;
    }
    if (event.click_count >= 2 && !this.isLocked() && nodeKind(this.doc.workflow.nodes.find((one) => one.id === id)) !== "start") {
      this.startRename(id, cx);
      return;
    }
    const many = this.selected().length > 1 && this.sel.nodes.includes(id);
    if (!many) this.select([id]);
    if (!this.isLocked()) this.startDrag(id, this.sel.nodes, point, this.sel.notes);
    cx.notify();
  }

  pressField(id, cx) {
    if (this.sel.node !== id) {
      this.select([id]);
      this.menu = null;
      cx.notify();
    }
  }

  dragging(id) {
    const from = this.drag?.moved ? this.drag.from[id] : null;
    return from ? { x: from.x + this.drag.delta.x, y: from.y + this.drag.delta.y } : null;
  }

  hoverNode(id, on, cx) {
    const next = on ? id : this.hover === id ? null : this.hover;
    if (next === this.hover) return;
    this.hover = next;
    cx.notify();
  }

  moved(event, cx) {
    if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
    if (!this.drag && !this.pan && !this.pull && !this.marquee && !this.shape && !this.ink) return;
    const point = this.local(event);
    if (event.pressed_button !== (this.pan?.button ?? "left")) {
      this.finishPointer(point, cx, true);
      return;
    }
    if (this.marquee) {
      const scene = this.lastScene;
      const camera = this.camera ?? scene.camera;
      this.marquee.to = point;
      const rect = rectOf(toWorld(this.marquee.from, camera), toWorld(point, camera));
      const hits = touching(rect, boxesOf(scene.workflow.nodes, scene.places, scene.heights));
      const notes = touching(rect, noteBoxes(scene.workflow.notes));
      this.select([...new Set([...this.marquee.base, ...hits])], null, [...new Set([...this.marquee.baseNotes, ...notes])]);
      cx.notify();
      return;
    }
    if (this.shape || this.ink) {
      const camera = this.camera ?? this.lastScene.camera;
      const world = toWorld(point, camera);
      if (this.shape) this.shape.to = world;
      else {
        const last = this.ink.points.at(-1);
        if (Math.hypot(world.x - last[0], world.y - last[1]) * camera.z >= 1.5) this.ink.points.push([world.x, world.y]);
      }
      cx.notify();
      return;
    }
    if (this.pan) {
      const from = this.pan.camera;
      this.setCamera({ ...from, x: from.x + point.x - this.pan.from.x, y: from.y + point.y - this.pan.from.y }, cx);
      return;
    }
    const camera = this.camera ?? this.lastScene.camera;
    if (this.drag) {
      const dx = point.x - this.drag.pointer.x;
      const dy = point.y - this.drag.pointer.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < MOVE_PX) return;
      this.drag.moved = true;
      const scene = this.lastScene;
      const start = this.drag.from[this.drag.id];
      const others = start ? Object.entries(boxesOf(scene.workflow.nodes, scene.places, scene.heights)).filter(([one]) => !this.drag.from[one]).map(([, box]) => box) : [];
      const guide = start ? guides({ x: start.x + dx / camera.z, y: start.y + dy / camera.z, w: NODE_W, h: scene.heights[this.drag.id] ?? 0 }, others, camera.z) : { dx: 0, dy: 0, lines: [] };
      this.drag.delta = { x: dx / camera.z + guide.dx, y: dy / camera.z + guide.dy };
      this.drag.exact = { x: guide.lines.some((line) => line.axis === "x"), y: guide.lines.some((line) => line.axis === "y") };
      this.guideLines = guide.lines;
      cx.notify();
      return;
    }
    this.pullTo(point, camera, cx);
  }

  pullTo(point, camera, cx) {
    const scene = this.lastScene;
    const world = toWorld(point, camera);
    let target = null;
    for (const node of scene.workflow.nodes) {
      const place = scene.places[node.id];
      const port = inPort(node, place);
      const inside = world.x >= place.x && world.x <= place.x + NODE_W && world.y >= place.y && world.y <= place.y + (scene.heights[node.id] ?? 0);
      if (inside || Math.hypot(world.x - port.x, world.y - port.y) * camera.z <= PORT_REACH) target = node.id;
    }
    this.pull.point = point;
    this.pull.target = target;
    this.pull.refused = target ? connectProblem(this.doc.workflow, this.pull.from, target, this.pull.branch) : null;
    this.refusal = this.pull.refused ? { text: this.pull.refused, at: point } : null;
    cx.notify();
  }

  startPull(id, branch, event, cx) {
    this.handle?.focus();
    if (this.isLocked()) return;
    const node = this.doc.workflow.nodes.find((one) => one.id === id);
    const place = this.lastScene.places[id];
    const point = this.local(event);
    this.menu = null;
    this.select([id]);
    const start = nodeKind(node) === "condition" ? { x: place.x + NODE_W, y: toWorld(point, this.camera ?? this.lastScene.camera).y } : { x: place.x + NODE_W, y: place.y + LABEL + PORT_Y };
    this.pull = { from: id, branch, start, point, target: null, refused: null };
    cx.notify();
  }

  released(event, cx) {
    if (!this.drag && !this.pan && !this.pull && !this.marquee && !this.shape && !this.ink) return;
    this.finishPointer(this.local(event), cx, false);
  }

  finishPointer(point, cx, cancel) {
    const drag = this.drag;
    const pull = this.pull;
    this.drag = null;
    this.pan = null;
    this.pull = null;
    const shape = this.shape;
    const ink = this.ink;
    this.marquee = null;
    this.shape = null;
    this.ink = null;
    this.guideLines = null;
    this.refusal = null;
    if (!cancel && drag?.moved) {
      let next = placeAll(this.doc.workflow, Object.fromEntries(Object.entries(drag.from).map(([id, from]) => [id, { x: from.x + drag.delta.x, y: from.y + drag.delta.y }])), drag.exact);
      if (drag.notes.length) next = moveNotes(next, drag.notes, drag.delta, drag.exact);
      this.commit(next, cx);
    }
    if (!cancel && shape) {
      const box = rectOf(shape.from, shape.to);
      const drawn = box.w >= 8 && box.h >= 8;
      this.makeNote("rect", drawn ? box : shape.from, drawn ? { w: box.w, h: box.h } : {}, cx);
      this.tool = "select";
    }
    if (!cancel && ink && ink.points.length > 1) this.makeNote("ink", { x: 0, y: 0 }, { points: simplify(ink.points, 1.5) }, cx);
    if (!cancel && pull) {
      if (pull.target && !pull.refused) this.link(pull.from, pull.target, pull.branch, cx);
      else if (!pull.target) this.openMenu({ kind: "add", at: point, link: { from: pull.from, branch: pull.branch } }, cx);
    }
    cx.notify();
  }

  link(from, to, branch, cx) {
    const made = connect(this.doc.workflow, from, to, branch);
    if (made.error) return;
    this.commit(made.workflow, cx);
    if (made.loop) this.select([], made.workflow.edges.length - 1);
  }

  wheel(event, cx) {
    const z = zoomOf();
    const point = this.local(event);
    const camera = this.camera ?? this.lastScene?.camera;
    if (!camera) return;
    if (event.modifiers?.platform || event.modifiers?.control) {
      this.setCamera(zoomAt(camera, camera.z * Math.exp((event.delta.y / z) * WHEEL_ZOOM), point), cx);
      return;
    }
    this.setCamera({ ...camera, x: camera.x + event.delta.x / z, y: camera.y + event.delta.y / z }, cx);
  }

  pinch(event, cx) {
    const camera = this.camera ?? this.lastScene?.camera;
    if (!camera) return;
    this.setCamera(zoomAt(camera, camera.z * (1 + event.delta), this.local(event)), cx);
  }

  zoomBy(factor, cx) {
    const camera = this.camera ?? this.lastScene?.camera;
    if (!camera) return;
    this.setCamera(zoomAt(camera, clampZoom(camera.z * factor), { x: this.viewport.width / 2, y: this.viewport.height / 2 }), cx);
  }

  fitView(cx) {
    if (this.lastScene) this.glideTo(fit(this.lastScene.box, this.viewport), cx);
  }

  centerOn(id, scene) {
    const place = scene.places[id];
    const camera = this.camera ?? scene.camera;
    const z = Math.max(camera.z, 0.75);
    this.glideTo({ z, x: this.viewport.width / 2 - (place.x + NODE_W / 2) * z, y: this.viewport.height / 2 - (place.y + (scene.heights[id] ?? 0) / 2) * z });
    this.select([id]);
  }

  tidyUp(cx) {
    if (!this.lastScene) return;
    const from = this.lastScene.places;
    this.commit(placeAll(this.doc.workflow, tidy(this.doc.workflow, this.lastScene.heights)), cx);
    if (this.doc.workflow !== this.lastScene.workflow) this.tidying = { from, start: Date.now(), workflow: this.doc.workflow };
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.fitView(cx);
    });
  }

  toggleMap(cx) {
    this.showMap = !this.showMap;
    store(MAP_KEY, this.showMap ? "1" : "0");
    cx.notify();
  }

  mapClick(event, map, cx) {
    const box = event.bounds;
    if (!box) return;
    const z = zoomOf();
    const point = { x: (event.position.x - box.x) / z, y: (event.position.y - box.y) / z };
    this.glideTo(fromMinimap(point, map, this.viewport, this.camera ?? this.lastScene.camera), cx);
  }

  setTool(tool, cx) {
    this.tool = tool;
    cx.notify();
  }

  nodeAnchor(id, scene) {
    const place = scene.places[id];
    if (!place) return { x: 16, y: 16 };
    const at = toScreen(place, this.camera ?? scene.camera);
    return { x: at.x + (NODE_W * (this.camera ?? scene.camera).z) / 2 - 130, y: at.y - 8 - 40 };
  }

  openMenu(menu, cx) {
    if (menu.kind === "add" && this.isLocked()) return;
    this.menu = menu;
    if (menu.kind === "add") {
      this.addSearch.set_value("");
      this.addSearch.focus();
    }
    if (menu.kind === "find") {
      this.findState.set_value("");
      this.findState.focus();
    }
    if (menu.kind === "answer") {
      const node = this.doc.workflow.nodes.find((one) => one.id === menu.node);
      this.answerState.set_value(answerText(node?.answer));
      this.answerProblem = null;
      this.answerState.focus();
    }
    cx.notify();
  }

  closeMenu(cx) {
    const ref = this.menu?.kind === "ref" ? this.field(this.menu.node, this.menu.field) : null;
    this.menu = null;
    this.answerProblem = null;
    if (ref) ref.focus();
    else this.handle?.focus();
    cx?.notify();
  }

  add(kind, cx) {
    const scene = this.lastScene;
    const menu = this.menu;
    const camera = this.camera ?? scene.camera;
    let at;
    if (menu?.link) {
      const world = toWorld(menu.at, camera);
      at = { x: world.x, y: world.y - LABEL - PORT_Y };
    } else if (menu?.at && menu.kind === "add" && !menu.fromBar) {
      at = toWorld(menu.at, camera);
    } else {
      at = freeSpot(scene.workflow.nodes, scene.places, scene.heights, toWorld({ x: this.viewport.width / 2, y: this.viewport.height / 2 }, camera));
    }
    const made = addNode(this.doc.workflow, kind, at, menu?.link ?? null, { folder: this.focusedFolder(), secret: makeSecret() });
    this.menu = null;
    this.commit(made.workflow, cx);
    this.select([made.id]);
    const node = made.workflow.nodes.find((one) => one.id === made.id);
    const first = node ? fieldsOf(node, made.workflow)[0] : null;
    if (first) this.field(made.id, first)?.focus();
    cx.notify();
  }

  edit(id, field, value, cx, close = false) {
    this.commit(setField(this.doc.workflow, id, field, value), cx);
    if (close) this.closeMenu(cx);
  }

  targets() {
    const listed = Array.isArray(this.paths?.targets) ? this.paths.targets : [];
    return listed.some((one) => one.name === GITHUB.name) ? listed : [GITHUB, ...listed];
  }

  target(name) {
    return this.targets().find((one) => one.name === name) ?? { name, label: name ?? "Pick", icon: "message-square" };
  }

  pickAgent(id, argv, cx) {
    const node = this.doc.workflow.nodes.find((one) => one.id === id);
    this.edit(id, "agent", setAgent(node?.agent, argv), cx, true);
  }

  saveAnswer(cx) {
    const id = this.menu?.node;
    if (!id) return;
    const parsed = parseAnswer(this.answerState.value());
    if (parsed.problems.length) {
      this.answerProblem = parsed.problems[0];
      cx.notify();
      return;
    }
    this.edit(id, "answer", parsed.answer, cx, true);
  }

  remove(cx, id = null) {
    this.menu = null;
    if (id == null && this.sel.edge != null) {
      this.commit(disconnect(this.doc.workflow, this.sel.edge), cx);
      this.select();
      return;
    }
    const targets = id != null ? [id] : this.sel.nodes;
    const notes = id != null ? [] : this.sel.notes;
    if ((!targets.length && !notes.length) || this.isLocked()) return;
    const next = removeNotes(removeNodes(this.doc.workflow, targets), notes);
    if (next === this.doc.workflow) return;
    this.deleteHot = false;
    this.hotEdges = null;
    this.select();
    this.commit(next, cx);
  }

  duplicate(cx, id = null) {
    this.menu = null;
    if (this.isLocked()) return;
    const made = duplicateNodes(this.doc.workflow, id != null ? [id] : this.sel.nodes, makeSecret);
    const notes = duplicateNotes(made.workflow, id != null ? [] : this.sel.notes);
    if (!made.ids.length && !notes.ids.length) return;
    this.commit(notes.workflow, cx);
    this.select(made.ids, null, notes.ids);
  }

  hotDelete(on, cx) {
    this.deleteHot = on;
    const ids = new Set(this.sel.nodes);
    this.hotEdges = on && ids.size ? new Set(this.doc.workflow.edges.flatMap((edge, index) => (ids.has(edge.from) || ids.has(edge.to) ? [index] : []))) : null;
    cx.notify();
  }

  loopMax(index, by, cx) {
    const edge = this.doc.workflow.edges[index];
    if (!edge) return;
    const max = Math.max(1, Math.min(20, (edge.max ?? 1) + by));
    if (max !== edge.max) this.commit(setLoopMax(this.doc.workflow, index, max), cx);
  }

  startRename(id, cx) {
    if (this.isLocked()) return;
    this.menu = null;
    this.renaming = id;
    this.renameProblem = null;
    this.renameState.set_value(id);
    this.renameState.focus();
    cx.notify();
  }

  finishRename(cx) {
    const from = this.renaming;
    if (!from) return;
    this.renaming = null;
    const to = this.renameState.value().trim();
    if (to && to !== from) {
      const made = renameNode(this.doc.workflow, from, to);
      if (made.error) notify({ title: "Workflows", body: made.error, level: "warning" });
      else {
        this.commit(made.workflow, cx);
        if (this.sel.node === from) this.select([to]);
      }
    }
    this.handle?.focus();
    cx.notify();
  }

  find(id, cx) {
    this.menu = null;
    if (this.lastScene) this.centerOn(id, this.lastScene);
    this.handle?.focus();
    cx.notify();
  }

  openRun() {
    this.openRunPopup(this.item());
  }

  setWorktree(on, cx) {
    this.commit(setWorktree(this.doc.workflow, on), cx);
    if (on) this.field(this.doc.workflow.nodes.find((one) => nodeKind(one) === "start")?.id, "worktree")?.focus();
  }

  runNow(id, cx) {
    this.menu = null;
    const item = this.item();
    if (!item) return;
    const key = `${item.name}/${id}`;
    const summary = shared(TRIGGERS_KEY);
    if (summary && typeof summary === "object" && summary[key]) {
      const next = { ...summary };
      delete next[key];
      setShared(TRIGGERS_KEY, next);
    }
    if (item.repo && !item.trusted) {
      this.openRunPopup(item);
      return;
    }
    this.act(`now:${id}`, ["run", item.name, ...this.fileArgs(item), "--trigger", id, "--event", "{}", "--json"], cx, { save: true });
  }

  missed(name, id) {
    const summary = shared(TRIGGERS_KEY);
    const entry = summary && typeof summary === "object" ? summary[`${name}/${id}`] : null;
    return entry?.missed ? entry : null;
  }

  hookUrl(name, node) {
    const port = this.paths?.port;
    return port ? `http://127.0.0.1:${port}/hook/${name}/${node.webhook?.secret ?? ""}` : null;
  }

  copy(text, cx) {
    cx.write_to_clipboard(text);
    notify({ title: "Workflows", body: "Copied the webhook's URL.", level: "success" });
  }

  newSecret(id, cx) {
    this.edit(id, "webhook", { secret: makeSecret() }, cx);
  }

  agentNamed(program) {
    if (!program) return null;
    const agent = (this.agents ?? []).find((one) => (one.run?.[0] ?? "").split("/").pop() === program);
    return agent ? { name: agent.name, program: agent } : { name: program, program: null };
  }

  chooseFolder(id, cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Run when a new file appears in" }).catch(() => null);
      if (folder) this.edit(id, "file.folder", this.shortFolder(folder), cx);
    });
  }

  localSpaces() {
    return (spaces() ?? []).filter((space) => !space.machine && space.folder);
  }

  shortFolder(folder) {
    const root = home();
    if (!folder) return folder;
    if (root && folder === root) return "~";
    return root && folder.startsWith(`${root}/`) ? `~/${folder.slice(root.length + 1)}` : folder;
  }

  spaceAt(folder) {
    return folder ? (this.localSpaces().find((space) => this.shortFolder(space.folder).replace(/\/+$/, "") === folder.replace(/\/+$/, "")) ?? null) : null;
  }

  spaceFill(space, t) {
    return spaceColor(space, shared("space.colors"), t);
  }

  focusedFolder() {
    const shown = this.localSpaces().find((space) => space.id === focused()?.space) ?? this.localSpaces()[0];
    return shown ? this.shortFolder(shown.folder) : "~/";
  }

  runNode(id, mode, cx) {
    this.menu = null;
    const item = this.item();
    const list = this.runs[item?.name] ?? [];
    if (!list.length) {
      this.openRunPopup(item, mode === "only" ? { only: id } : { from: id });
      cx.notify();
      return;
    }
    if (item.repo && !item.trusted) {
      this.openRunPopup(item, mode === "only" ? { only: id } : { from: id });
      cx.notify();
      return;
    }
    this.act(`${mode}:${id}`, ["run", item.name, ...this.fileArgs(item), mode === "only" ? "--only" : "--from", id, "--json"], cx, { save: true });
  }

  decide(action, id, cx) {
    const chosen = this.lastScene?.run;
    if (!chosen) return;
    this.act(`${action}:${id}`, [action, chosen.id, "--node", id], cx);
  }

  showAgent(id) {
    const scene = this.lastScene;
    const terminal = scene?.run ? agentTerminal(scene.run, scene.workflow, id) : null;
    if (terminal && (terminals() ?? []).some((one) => one.address === terminal)) run("pane.focus", { terminal });
  }

  liveAgent(id, scene) {
    const terminal = scene.run ? agentTerminal(scene.run, scene.workflow, id) : null;
    return Boolean(terminal && (terminals() ?? []).some((one) => one.address === terminal));
  }

  key(event, cx) {
    const key = event.key;
    const mods = event.modifiers ?? {};
    if (key === "escape") {
      if (this.editingNote) this.finishNote(cx);
      else if (this.preview) this.backFromVersion(cx);
      else if (!["select", "hand"].includes(this.tool)) this.setTool("select", cx);
      else if (this.menu) this.closeMenu(cx);
      else if (this.pull || this.drag) this.finishPointer(this.pull?.point ?? { x: 0, y: 0 }, cx, true);
      else if (this.typing) {
        this.fields.get(this.typing)?.blur();
        this.handle?.focus();
      } else {
        this.select();
        cx.notify();
      }
      return;
    }
    if (this.menu?.kind === "ref" && (key === "up" || key === "down")) return this.moveRef(key === "up" ? -1 : 1, cx);
    if (this.typing || this.renaming || this.menu) return;
    if (typeof this.handle?.is_focused === "function" && !this.handle.is_focused()) return;
    const cmd = mods.platform;
    if (cmd && key === "z") return mods.shift ? this.redo(cx) : this.undo(cx);
    if (cmd && key === "y") return this.redo(cx);
    if (cmd && key === "a") return this.selectAll(cx);
    if (cmd && key === "d") return this.duplicate(cx);
    if (cmd && key === "g") return mods.shift ? this.ungroup(cx) : this.group(cx);
    if (cmd && key === "f") return this.openMenu({ kind: "find", at: { x: this.viewport.width / 2 - 130, y: this.viewport.height - 330 } }, cx);
    if (cmd) return;
    if (key === "space") {
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        cx.notify();
      }
      return;
    }
    if (key === "backspace" || key === "delete") return this.remove(cx);
    if (key === "!" || (mods.shift && key === "1")) return this.fitView(cx);
    if (mods.shift && key === "t") return this.tidyUp(cx);
    if (key === "v") return this.setTool("select", cx);
    if (key === "h") return this.setTool("hand", cx);
    if (["n", "t", "r", "p"].includes(key) && !this.isLocked()) return this.setTool({ n: "note", t: "text", r: "rect", p: "pen" }[key], cx);
    if (key === "enter" && this.sel.node) {
      const node = this.doc.workflow.nodes.find((one) => one.id === this.sel.node);
      const first = FIELDS[nodeKind(node)]?.[0];
      if (first) this.field(node.id, first)?.focus();
    }
  }

  runPopup(t) {
    const local = (spaces() ?? []).filter((space) => !space.machine);
    const missing = missingInputs(this.inputs, this.values);
    const rows = Math.min(Math.max(local.length, 1), RUN_POPUP.spacesMax);
    const title = this.only ? `Run ${this.only} alone` : this.from ? `Run ${this.title} from ${this.from}` : `Run ${this.title}`;
    return v_flex()
      .id("workflows-run-popup")
      .size_full()
      .p(RUN_POPUP.padding)
      .gap(12)
      .child(
        v_flex()
          .gap(2)
          .child(div().text_size(TEXT.title).font_semibold().text_color(t.foreground).child(title))
          .child(div().text_size(TEXT.base).text_color(t.unknown).child(this.worktree?.label === "In a new worktree:" ? "Opens a new tab in a new worktree, without leaving this one." : "Opens a new tab in the space you pick, without leaving this one.")),
      )
      .child(
        v_flex()
          .id("workflows-run-body")
          .flex_1()
          .min_h(0)
          .gap(12)
          .overflow_y_scrollbar()
          .when(this.trust != null, (el) =>
            el.child(
              v_flex()
                .id("workflows-run-trust")
                .gap(8)
                .p(12)
                .rounded(10)
                .bg(t.accent + "0F")
                .border_1()
                .border_color(t.accent + "59")
                .child(
                  h_flex()
                    .gap(8)
                    .items_center()
                    .child(icon("circle-alert", { size: 14, color: t.accent }))
                    .child(div().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(`Written in ${this.trust.repoName}, not by you`)),
                )
                .child(div().text_size(TEXT.base).text_color(t.muted).child("Its agents and commands run as you. Read them before the first run:"))
                .child(
                  v_flex()
                    .p(8)
                    .gap(2)
                    .rounded(7)
                    .bg(t.background)
                    .border_1()
                    .border_color(t.foreground + "14")
                    .children(this.trust.lines.map((line) => div().text_size(TEXT.md).font_family(MONO).text_color(t.foreground).child(line))),
                ),
            ),
          )
          .children(
            this.inputs.map((one) =>
              v_flex()
                .id(`workflows-input-${one.name}`)
                .gap(4)
                .child(div().text_size(TEXT.sm).font_semibold().text_color(t.muted).child(one.required ? `${one.label} (required)` : one.label))
                .child(input(this.states[one.name], t, { focused: false })),
            ),
          )
          .child(
            v_flex()
              .gap(4)
              .child(heading("Space", t))
              .child(
                v_flex()
                  .id("workflows-spaces")
                  .h(rows * RUN_POPUP.space)
                  .overflow_y_scrollbar()
                  .children(local.map((space) => menuItem(`workflows-space-${space.id}`, { icon: "folder", label: space.name, check: space.id === this.space, onClick: (cx) => this.pickSpace(space.id, cx) }, t))),
              ),
          )
          .when(this.worktree != null, (el) =>
            el.child(
              h_flex()
                .id("workflows-run-worktree")
                .h(28)
                .px(10)
                .gap(8)
                .items_center()
                .rounded(8)
                .bg(t.foreground + "08")
                .border_1()
                .border_color(t.foreground + "14")
                .child(icon("git-branch", { size: 13, color: t.muted }))
                .child(div().flex_none().text_size(TEXT.base).text_color(t.muted).child(this.worktree.label))
                .child(div().min_w(0).truncate().text_size(TEXT.base).font_family(MONO).text_color(t.foreground).child(this.worktree.branch)),
            ),
          )
          .when(this.failure != null, (el) => el.child(div().text_size(TEXT.base).text_color(t.blocked).child(this.failure)))
      )
      .child(
        h_flex()
          .justify_end()
          .gap(8)
          .child(button("workflows-cancel", { label: "Cancel", variant: "ghost", onClick: () => closeOverlay(this.overlay) }, t))
          .child(button("workflows-start", { label: this.trust ? "Trust and run" : "Run", icon: "play", variant: "primary", disabled: missing.length > 0 || !this.space, loading: this.starting, onClick: (cx) => this.startRun(cx) }, t)),
      );
  }

  pickSpace(id, cx) {
    this.space = id;
    cx.notify();
  }
}
