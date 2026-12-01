import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { readTextFile, shared, watchFolder, window } from "herdr";
import { button, emptyState, icon, TEXT, viewCard } from "../../kit/kit.js";
import { newDoc } from "../../lib/canvas/document.js";
import { CANVAS_REQUEST } from "../../lib/open-canvas.js";
import { boxAround, fit } from "../../lib/canvas/geometry.js";
import { gridLayer, overLayer } from "../../lib/canvas/paint.js";
import { folderOf, nameOf } from "../../lib/paths.js";
import { edgeLayer, nodeLayer, zoomLayer } from "./board.js";
import { boxesOf, parseCanvas, sceneOf, serializeCanvas } from "./logic.js";
import { MAP_KEY, showBoard } from "./state.js";

const POLL_MS = 5000;
const REQUEST_MS = 10 * 1000;

export const withBody = (Base) =>
  class extends Base {
    initBody(cx) {
      this.handle = cx.focus_handle();
      this.doc = null;
      this.broken = null;
      this.opening = null;
      this.watch = null;
      this.touched = false;
      this.saveError = null;
      this.initCamera(MAP_KEY);
      this.initEdit();
      this.select();
      this.drag = null;
      this.pan = null;
      this.marquee = null;
    }

    pollBoard(cx) {
      cx.timer.every(POLL_MS, (cx) => {
        if (window()?.visible === false || this.opening) return;
        const file = this.doc?.file ?? this.broken?.file;
        if (file) cx.spawn(async (cx) => this.reread(file, cx));
      });
    }

    followRequest(cx) {
      const request = shared(CANVAS_REQUEST);
      if (!request?.at || !request.file || request.at === this.requestAt) return;
      this.requestAt = request.at;
      if (Date.now() - request.at > REQUEST_MS) return;
      cx.spawn(async () => showBoard(request.file, { recent: true }));
    }

    followBoard(cx) {
      const file = this.shownFile();
      const open = this.doc?.file ?? this.broken?.file ?? null;
      if (!file || file === open || file === this.opening) return;
      this.openBoard(file, cx);
    }

    openBoard(file, cx) {
      this.opening = file;
      cx.spawn(async (cx) => {
        if (this.doc?.dirty) await this.write(this.doc).catch(() => {});
        const text = await readTextFile(file).catch(() => undefined);
        if (this.opening !== file || this.closed) return;
        this.opening = null;
        if (text === null) {
          this.gone.add(file);
          cx.notify();
          return;
        }
        this.remember();
        this.leaveBoard();
        this.openText(file, text);
        this.camera = this.cameras[file] ?? null;
        this.touched = Boolean(this.cameras[file]);
        this.followFile(file, cx);
        cx.notify();
      });
    }

    leaveBoard() {
      this.select();
      this.publishSelection?.();
      this.drag = null;
      this.pan = null;
      this.marquee = null;
      this.saveError = null;
      this.glide = null;
    }

    openText(file, text) {
      const parsed = text == null ? { board: null, problems: ["the file can't be read"] } : parseCanvas(text);
      this.doc = parsed.board ? newDoc({ name: file, file, base: text, model: parsed.board }) : null;
      this.broken = parsed.board ? null : { file, problem: parsed.problems[0] };
    }

    followFile(file, cx) {
      this.watch?.cancel();
      const folder = folderOf(file);
      const here = () => !this.closed && (this.doc?.file ?? this.broken?.file) === file;
      cx.spawn(async (cx) => {
        while (here()) {
          const watch = watchFolder(folder);
          this.watch = watch;
          try {
            await watch;
          } catch {
            await cx.sleep(POLL_MS);
          }
          if (this.watch !== watch || !here()) return;
          await this.reread(file, cx);
        }
      });
    }

    async reread(file, cx) {
      const text = await readTextFile(file).catch(() => undefined);
      if (text === undefined) return;
      if (text === null) {
        if ((this.doc?.file ?? this.broken?.file) !== file) return;
        this.gone.add(file);
        this.watch?.cancel();
        this.doc = null;
        this.broken = null;
        this.leaveBoard();
        cx.notify();
        return;
      }
      if (this.broken?.file === file) {
        this.openText(file, text);
        cx.notify();
        return;
      }
      if (this.doc?.file !== file) return;
      const parsed = parseCanvas(text);
      const before = this.doc.model;
      this.takeText(text, parsed.board, parsed.problems[0]);
      if (this.doc.model !== before && !this.touched) this.glideTo(fit(boxAround(Object.values(boxesOf(this.doc.model))), this.viewport), cx);
      cx.notify();
    }

    textOf(board) {
      return serializeCanvas(board);
    }

    modelOf(text) {
      return parseCanvas(text).board;
    }

    placed(board) {
      return board;
    }

    pathOf(doc) {
      return doc.file;
    }

    fileLabel(doc) {
      return nameOf(doc.file);
    }

    setCamera(camera, cx) {
      this.touched = true;
      super.setCamera(camera, cx);
    }

    mapClick(event, map, cx) {
      this.touched = true;
      super.mapClick(event, map, cx);
    }

    filePath(file) {
      if (!file || file.startsWith("/")) return file;
      const root = this.repoOfFile(this.doc.file)?.root ?? folderOf(this.doc.file);
      return `${root}/${file}`;
    }

    isSelected(id) {
      return this.sel.nodes.includes(id);
    }

    scene(file) {
      const board = this.doc.model;
      const now = Date.now();
      if (!this.camera && this.viewport.width) this.camera = this.cameras[file] ?? fit(boxAround(Object.values(boxesOf(board))), this.viewport);
      const camera = this.shownCamera(now);
      const parts = sceneOf(board, { viewport: this.viewport, camera, moved: (id) => this.movedBox?.(id) ?? null });
      return { name: file, file, board, camera, viewport: this.viewport, now, ...parts };
    }

    body(t) {
      const empty = (id, state) => viewCard(id, t).size_full().child(emptyState(state, t));
      if (!this.loaded && !this.doc && !this.broken) return viewCard("canvas-loading", t).size_full();
      if (!this.doc && !this.broken && !this.shownFile()) {
        const action = button("canvas-empty-new", { label: "New canvas", icon: "plus", variant: "primary", onClick: () => this.openNew() }, t);
        return empty("canvas-empty", { icon: "shapes", title: "No canvases yet", detail: "A canvas is a .canvas file in one of your spaces' repositories, drawn here and read by agents.", action });
      }
      if (this.broken) return empty("canvas-broken", { icon: "exclamation", title: `${nameOf(this.broken.file)} can't be drawn`, detail: this.broken.problem });
      if (!this.doc) return viewCard("canvas-loading", t).size_full();
      return this.board(t);
    }

    board(t) {
      const scene = this.scene(this.doc.file);
      this.lastScene = scene;
      const edges = edgeLayer(this, scene, t);
      return this.boardEvents(
        viewCard("canvas-board", t)
          .relative()
          .size_full()
          .overflow_hidden()
          .when(this.handle != null, (el) => el.track_focus(this.handle))
          .on_size_change((size, cx) => this.resized(size, cx))
          .on_scroll_wheel((event, cx) => this.wheel(event, cx))
          .on_pinch((event, cx) => this.pinch(event, cx))
          .on_key_down((event, cx) => this.key(event, cx)),
      ).children(
        [
          gridLayer(scene.viewport, scene.camera, t),
          ...nodeLayer(this, scene, t, true),
          ...edges.paths,
          ...nodeLayer(this, scene, t, false),
          ...edges.labels,
          ...overLayer("canvas", this, scene.camera, t),
          ...(this.toolLayers?.(scene, t) ?? []),
          ...zoomLayer(this, scene, t),
          this.noticesLayer(t),
        ].filter(Boolean),
      );
    }

    noticesLayer(t) {
      const notes = [];
      if (this.doc?.conflict) {
        notes.push({
          id: "conflict",
          color: t.working,
          text: "The file changed outside while you were editing.",
          actions: [button("canvas-keep-mine", { label: "Keep mine", size: "sm", onClick: (cx) => this.keepMine(cx) }, t), button("canvas-take-file", { label: "Take the file's", size: "sm", onClick: (cx) => this.takeFile(cx) }, t)],
        });
      }
      if (this.saveError) notes.push({ id: "save", color: t.blocked, text: this.saveError });
      if (!notes.length) return null;
      return v_flex()
        .id("canvas-notices")
        .absolute()
        .left(16)
        .top(12)
        .max_w(560)
        .gap(6)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .children(
          notes.map((note) =>
            h_flex()
              .id(`canvas-notice-${note.id}`)
              .gap(8)
              .px(10)
              .py(6)
              .items_center()
              .rounded(8)
              .bg(t.raised)
              .border_1()
              .border_color(note.color + "66")
              .child(icon("exclamation", { size: 12, color: note.color }))
              .child(div().min_w(0).flex_1().text_size(TEXT.base).text_color(note.color).child(note.text))
              .children(note.actions ?? []),
          ),
        );
    }
  };
