import { div } from "gpui-kit";
import { InputState, TextareaState, h_flex } from "gpui-base";
import { exec, notify, pickFiles, run } from "herdr";
import { boardToolbar, canvasBar, cornerHandle, input, port, refusal, textareaField } from "../../kit/kit.js";
import { toScreen } from "../../lib/canvas/geometry.js";
import { openMarkdown } from "../../lib/open-markdown.js";
import { MARKDOWN_FILE } from "../../lib/paths.js";
import { addNode, boxAt, connect, duplicateItems, isBoardFile, moveNodes, nodeAt, relativeTo, removeItems, resizeNode, setColor, setEdge, setNode, setShape, shapeOf, SIDES, sidePoint } from "./logic.js";
import { showBoard } from "./state.js";

const SHAPES = ["rectangle", "circle", "diamond"];
const TOOL_KEYS = { v: "select", h: "hand", n: "note", t: "text", r: "shape", a: "arrow", f: "group", i: "file", l: "link" };
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const TOOLBAR_W = 300;

export function boardTools(shape) {
  return [
    { id: "note", icon: "sticky-note", tooltip: "Note  N" },
    { id: "text", icon: "type", tooltip: "Text  T" },
    { id: "shape", icon: shape === "circle" ? "circle" : shape === "diamond" ? "diamond" : "square", tooltip: "Shape  R" },
    { id: "arrow", icon: "arrow-up-right", tooltip: "Arrow  A" },
    { id: "group", icon: "frame", tooltip: "Frame  F" },
    { id: "file", icon: "file-text", tooltip: "File  I" },
    { id: "link", icon: "link", tooltip: "Link  L" },
  ];
}

export const withEdit = (Base) =>
  class extends Base {
    initEdit() {
      this.shapeKind = "rectangle";
      this.editing = null;
      this.pull = null;
      this.resize = null;
      this.drawing = null;
      this.refusal = null;
      this.deleteHot = false;
      this.textState = TextareaState.new({ placeholder: "Write in Markdown" });
      this.textState.on("blur", (_e, cx) => this.editing?.kind === "text" && this.finishEditing(cx));
      this.lineState = InputState.new({ placeholder: "" });
      this.lineState.on("submit", (_e, cx) => this.finishEditing(cx));
      this.lineState.on("blur", (_e, cx) => this.editing && this.editing.kind !== "text" && this.finishEditing(cx));
    }

    canEdit() {
      return Boolean(this.doc) && !this.doc.conflict;
    }

    node(id) {
      return this.doc?.model.nodes.find((one) => one.id === id) ?? null;
    }

    pickTool(tool, cx) {
      if (tool === "shape" && this.tool === "shape") this.shapeKind = SHAPES[(SHAPES.indexOf(this.shapeKind) + 1) % SHAPES.length];
      this.setTool(tool, cx);
    }

    addDrawn(kind, world, box, cx) {
      if (!this.canEdit()) return;
      const made = addNode(this.doc.model, kind, boxAt(kind, world, box));
      this.tool = "select";
      this.commit(made.board, cx);
      this.select([made.id]);
      this.publishSelection?.();
      if (kind === "group") this.editLabel(made.id, cx);
      else this.editText(made.id, cx);
    }

    addFile(world, cx) {
      this.tool = "select";
      cx.spawn(async (cx) => {
        const picked = await pickFiles({ prompt: "A file for the canvas", multiple: false }).catch(() => null);
        const path = picked?.[0];
        if (!path || !this.canEdit()) return;
        const root = this.repoOfFile(this.doc.file)?.root ?? null;
        const made = addNode(this.doc.model, "file", boxAt("file", world), { file: relativeTo(root, path) });
        this.commit(made.board, cx);
        this.select([made.id]);
        this.publishSelection?.();
        cx.notify();
      });
    }

    addLink(world, cx) {
      const made = addNode(this.doc.model, "link", boxAt("link", world), { url: "" });
      this.tool = "select";
      this.commit(made.board, cx);
      this.select([made.id]);
      this.publishSelection?.();
      this.editUrl(made.id, cx);
    }

    openNode(id, cx) {
      const node = this.node(id);
      if (!node) return;
      if (node.type === "group") return this.canEdit() && this.editLabel(id, cx);
      if (node.type === "link") return node.url ? this.openOutside(node.url) : this.editUrl(id, cx);
      if (node.type === "file") return this.openFile(this.filePath(node.file));
      if (this.canEdit()) this.editText(id, cx);
    }

    openFile(path) {
      if (isBoardFile(path)) return showBoard(path, { recent: !this.boardEntry(path) });
      if (MARKDOWN_FILE.test(path)) {
        run("layout.select", { stack: "views", child: "workspace" });
        openMarkdown(path);
        return;
      }
      this.openOutside(path);
    }

    openOutside(target) {
      exec("open", [target]).catch((error) => notify({ title: "Canvas", body: `Could not open ${target}: ${error?.message ?? error}`, level: "error" }));
    }

    editText(id, cx) {
      const node = this.node(id);
      if (!node || node.type !== "text") return;
      this.editing = { kind: "text", id };
      this.textState.set_value(node.text ?? "");
      this.textState.focus();
      this.typing = true;
      cx.notify();
    }

    editLine(kind, id, value, placeholder, cx) {
      this.editing = { kind, id };
      this.lineState.set_value(value ?? "");
      this.lineState.set_placeholder?.(placeholder);
      this.lineState.focus();
      this.typing = true;
      cx.notify();
    }

    editLabel(id, cx) {
      this.editLine("label", id, this.node(id)?.label ?? "", "Frame name", cx);
    }

    editUrl(id, cx) {
      this.editLine("url", id, this.node(id)?.url ?? "", "https://", cx);
    }

    editEdgeLabel(id, cx) {
      this.editLine("edge", id, this.doc.model.edges.find((edge) => edge.id === id)?.label ?? "", "Label", cx);
    }

    finishEditing(cx) {
      const editing = this.editing;
      if (!editing) return;
      this.editing = null;
      this.typing = false;
      const board = this.doc?.model;
      if (board) {
        if (editing.kind === "text") {
          const text = this.textState.value();
          if (this.node(editing.id) && text !== (this.node(editing.id).text ?? "")) this.commit(setNode(board, editing.id, { text }), cx);
        } else if (editing.kind === "edge") {
          const label = this.lineState.value().trim();
          if (label !== (board.edges.find((edge) => edge.id === editing.id)?.label ?? "")) this.commit(setEdge(board, editing.id, { label }), cx);
        } else {
          const key = editing.kind === "label" ? "label" : "url";
          const value = this.lineState.value().trim();
          if (this.node(editing.id) && value !== (this.node(editing.id)[key] ?? "")) this.commit(setNode(board, editing.id, { [key]: value }), cx);
        }
      }
      this.handle?.focus();
      cx.notify();
    }

    editingText(id) {
      return this.editing?.kind === "text" && this.editing.id === id;
    }

    renamingGroup(id) {
      return this.editing?.kind === "label" && this.editing.id === id;
    }

    editingLabel(id) {
      return this.editing?.kind === "edge" && this.editing.id === id;
    }

    editingUrl(id) {
      return this.editing?.kind === "url" && this.editing.id === id;
    }

    textEditor(_node, scene, t) {
      const z = scene.camera.z;
      const box = scene.boxes[this.editing.id];
      return textareaField(this.textState, t, { z, rows: Math.max(1, Math.floor((box.h - 40) / 18)), focused: true });
    }

    groupEditor(t, z) {
      return div().w(180 * z).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(input(this.lineState, t, { height: 20 * z }));
    }

    labelEditor(t, z) {
      return div().w(160 * z).child(input(this.lineState, t, { height: 22 * z }));
    }

    urlEditor(t, z) {
      return div().w_full().px(10 * z).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(input(this.lineState, t, { height: 26 * z }));
    }

    moveSelection(drag, cx) {
      const places = Object.fromEntries(Object.entries(drag.from).map(([id, from]) => [id, { x: from.x + drag.delta.x, y: from.y + drag.delta.y }]));
      this.commit(moveNodes(this.doc.model, places, drag.exact), cx);
    }

    resizeTo(id, box, cx) {
      this.commit(resizeNode(this.doc.model, id, box), cx);
    }

    dropPull(pull, point, cx) {
      if (pull.refused) return;
      if (pull.target) {
        const made = connect(this.doc.model, pull.from, pull.fromSide, pull.target, pull.toSide);
        if (made.id) {
          this.commit(made.board, cx);
          this.select([], made.id);
          this.publishSelection?.();
        }
        return;
      }
      const world = this.world(point);
      if (nodeAt(this.doc.model, world, this.lastScene.boxes)) return;
      const box = boxAt("note", world);
      const placed = { ...box, x: world.x - (pull.fromSide === "left" ? box.w : pull.fromSide === "right" ? 0 : box.w / 2), y: world.y - (pull.fromSide === "top" ? box.h : pull.fromSide === "bottom" ? 0 : box.h / 2) };
      const added = addNode(this.doc.model, "note", placed);
      const toSide = { left: "right", right: "left", top: "bottom", bottom: "top" }[pull.fromSide];
      const linked = connect(added.board, pull.from, pull.fromSide, added.id, toSide);
      this.commit(linked.board, cx);
      this.select([added.id]);
      this.publishSelection?.();
      this.editText(added.id, cx);
    }

    remove(cx) {
      if (!this.canEdit()) return;
      const next = removeItems(this.doc.model, this.sel.nodes, this.sel.edge ? [this.sel.edge] : []);
      if (next === this.doc.model) return;
      this.deleteHot = false;
      this.select();
      this.publishSelection?.();
      this.commit(next, cx);
    }

    duplicate(cx) {
      if (!this.canEdit() || !this.sel.nodes.length) return;
      const made = duplicateItems(this.doc.model, this.sel.nodes);
      this.commit(made.board, cx);
      this.select(made.ids);
      this.publishSelection?.();
    }

    selectAll(cx) {
      if (!this.doc) return;
      this.select(this.doc.model.nodes.map((node) => node.id));
      this.publishSelection?.();
      cx.notify();
    }

    paint(color, cx) {
      if (!this.canEdit()) return;
      this.commit(setColor(this.doc.model, this.sel.nodes, this.sel.edge ? [this.sel.edge] : [], color), cx);
    }

    reshape(shape, cx) {
      const id = this.sel.node;
      if (!this.canEdit() || !id) return;
      this.commit(setShape(this.doc.model, id, shape), cx);
    }

    hotDelete(on, cx) {
      this.deleteHot = on;
      cx.notify();
    }

    pruneSelection() {
      const ids = new Set(this.doc.model.nodes.map((node) => node.id));
      const edge = this.sel.edge && this.doc.model.edges.some((one) => one.id === this.sel.edge) ? this.sel.edge : null;
      this.select(this.sel.nodes.filter((id) => ids.has(id)), edge);
      this.publishSelection?.();
    }

    afterChange() {
      if (this.editing && !this.node(this.editing.id) && !this.doc.model.edges.some((edge) => edge.id === this.editing.id)) {
        this.editing = null;
        this.typing = false;
      }
    }

    keyEdit(event, cx) {
      const key = event.key;
      const mods = event.modifiers ?? {};
      if (key === "escape") {
        if (this.editing) this.finishEditing(cx);
        else if (this.gesture()) this.finishPointer({ x: 0, y: 0 }, cx, true);
        else if (this.tool !== "select") this.setTool("select", cx);
        else {
          this.select();
          this.publishSelection?.();
          cx.notify();
        }
        return true;
      }
      if (this.typing) return true;
      if (typeof this.handle?.is_focused === "function" && !this.handle.is_focused()) return true;
      if (mods.platform) {
        if (key === "z") mods.shift ? this.redo(cx) : this.undo(cx);
        else if (key === "y") this.redo(cx);
        else if (key === "a") this.selectAll(cx);
        else if (key === "d") this.duplicate(cx);
        return true;
      }
      if (key === "backspace" || key === "delete") {
        this.remove(cx);
        return true;
      }
      if (key === "enter" && this.sel.node) {
        this.openNode(this.sel.node, cx);
        return true;
      }
      if (TOOL_KEYS[key] && !mods.shift) {
        this.pickTool(TOOL_KEYS[key], cx);
        return true;
      }
      return false;
    }

    orderEdit(command, cx) {
      if (!this.doc || this.typing) return;
      if (command === "duplicate") this.duplicate(cx);
      else if (command === "select-all") this.selectAll(cx);
    }

    toolLayers(scene, t) {
      const out = [];
      const z = scene.camera.z;
      const drawn = this.drawnBox();
      if (drawn) {
        const at = toScreen(drawn, scene.camera);
        out.push(div().id("canvas-drawing").absolute().left(at.x).top(at.y).w(drawn.w * z).h(drawn.h * z).rounded(8 * z).border_1().border_color(t.accent).bg(t.accent + "14"));
      }
      out.push(...this.handleLayer(scene, t));
      const toolbar = this.toolbarLayer(scene, t);
      if (toolbar) out.push(toolbar);
      out.push(
        h_flex()
          .id("canvas-bar-row")
          .absolute()
          .left(0)
          .right(0)
          .bottom(16)
          .justify_center()
          .child(
            div()
              .id("canvas-bar-hold")
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(canvasBar("canvas-tools", { tool: this.tool, tools: boardTools(this.shapeKind), search: false, add: false, onSelect: (cx) => this.setTool("select", cx), onHand: (cx) => this.setTool("hand", cx), onTool: (tool, cx) => this.pickTool(tool, cx) }, t)),
          ),
      );
      if (this.refusal) out.push(div().id("canvas-refusal").absolute().left(this.refusal.at.x + 14).top(this.refusal.at.y + 10).child(refusal(this.refusal.text, t)));
      return out;
    }

    handleLayer(scene, t) {
      if (!this.canEdit() || this.drag?.moved || this.marquee || this.editing) return [];
      const out = [];
      const id = this.sel.node;
      const box = id ? scene.boxes[id] : null;
      if (!box || !scene.shown.has(id)) return out;
      const camera = scene.camera;
      for (const side of SIDES) {
        const at = toScreen(sidePoint(box, side), camera);
        out.push(
          div()
            .id(`canvas-handle-${side}`)
            .absolute()
            .left(at.x - 11)
            .top(at.y - 11)
            .child(port(`canvas-handle-dot-${side}`, { state: this.pull ? "target" : "idle", onMouseDown: (event, cx) => (cx.stop_propagation(), this.pressHandle(id, side, event, cx)) }, t)),
        );
      }
      for (const corner of CORNERS) {
        const at = toScreen({ x: corner.includes("left") ? box.x : box.x + box.w, y: corner.includes("top") ? box.y : box.y + box.h }, camera);
        out.push(div().id(`canvas-corner-${corner}`).absolute().left(at.x - 5).top(at.y - 5).child(cornerHandle(`canvas-corner-dot-${corner}`, { onMouseDown: (event, cx) => this.pressCorner(id, corner, event, cx) }, t)));
      }
      return out;
    }

    toolbarLayer(scene, t) {
      if (!this.canEdit() || this.drag?.moved || this.marquee || this.pull || this.resize || this.editing) return null;
      const nodes = this.sel.nodes.filter((id) => scene.boxes[id]);
      const edge = this.sel.edge ? scene.routes.find((route) => route.edge.id === this.sel.edge) : null;
      if (!nodes.length && !edge) return null;
      let anchor;
      if (nodes.length) {
        const boxes = nodes.map((id) => scene.boxes[id]);
        const left = Math.min(...boxes.map((box) => box.x));
        const right = Math.max(...boxes.map((box) => box.x + box.w));
        const top = Math.min(...boxes.map((box) => box.y));
        anchor = toScreen({ x: (left + right) / 2, y: top }, scene.camera);
      } else anchor = toScreen({ x: (edge.from.x + edge.to.x) / 2, y: Math.min(edge.from.y, edge.to.y) }, scene.camera);
      const single = nodes.length === 1 ? this.node(nodes[0]) : null;
      const colors = [...nodes.map((id) => this.node(id)?.color ?? null), ...(edge ? [edge.edge.color ?? null] : [])];
      const color = colors.every((one) => one === colors[0]) ? colors[0] : undefined;
      return div()
        .id("canvas-toolbar")
        .absolute()
        .left(anchor.x - TOOLBAR_W / 2)
        .top(Math.max(8, anchor.y - 52))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(
          boardToolbar(
            "canvas-board-toolbar",
            {
              color,
              shape: single?.type === "text" && single.styleAttributes?.border !== "invisible" ? shapeOf(single) : null,
              hot: this.deleteHot,
              onColor: (value, cx) => this.paint(value, cx),
              onShape: (shape, cx) => this.reshape(shape, cx),
              onDuplicate: nodes.length ? (cx) => this.duplicate(cx) : null,
              onDelete: (cx) => this.remove(cx),
              onDeleteHover: (on, cx) => this.hotDelete(on, cx),
            },
            t,
          ),
        );
    }
  };
