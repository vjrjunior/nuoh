import { InputState, TextareaState, h_flex } from "gpui-base";
import { spaces, terminals, window } from "herdr";
import { button, emptyState, viewCard } from "../../kit/kit.js";
import { graphOf } from "../../lib/workflow.js";
import { runStatus } from "../../lib/workflow-run.js";
import { barsLayer, drawerLayer, edgesLayer, gridLayer, groupLayer, menuLayer, nodeLayer, noteLayer, noticesLayer, overLayer, portLayer, shapeLayer, toolbarLayer } from "./board.js";
import { bounds, COMET_MS, ease, lerpCamera, lerpPlaces, fit, placesOf } from "./canvas.js";
import { checked, heightsOf, historyFor, liveRuns, viewsOf } from "./logic.js";
import { MAP_KEY, viewState, setView, stored } from "./state.js";

const GLIDE_MS = 280;
const TIDY_MS = 400;
const FRAME_MS = 16;

export const withBody = (Base) =>
  class extends Base {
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
      const status = runStatus(chosen, live.has(chosen?.id), now);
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
      return runStatus(one, scene.live.has(one?.id), scene.now);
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

    animate(cx) {
      const ms = this.glide || this.tidying ? FRAME_MS : this.comets ? COMET_MS : null;
      if (ms === this.tickMs) return;
      this.ticker?.cancel?.();
      this.ticker = null;
      this.tickMs = ms;
      if (ms) this.ticker = cx.timer.every(ms, (cx) => window()?.visible !== false && cx.notify());
    }
  };
