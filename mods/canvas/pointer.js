import { nearestRoute, rectOf, toScreen, toWorld } from "../../lib/canvas/geometry.js";
import { boxAt, connectProblem, curveBetween, DRAWN, dragSet, marqueeIds, nearestSide, nodeAt, resizedBox, sidePoint } from "./logic.js";

const DRAW_KIND = { note: "note", text: "text", group: "group" };

export const withBoardPointer = (Base) =>
  class extends Base {
    boardEvents(el) {
      return el
        .when(this.tool === "hand" || this.spaceHeld || this.pan != null, (el) => (this.pan ? el.cursor_grabbing() : el.cursor_grab()))
        .when(this.tool !== "select" && this.tool !== "hand" && !this.spaceHeld, (el) => el.cursor_crosshair())
        .on_mouse_down("left", (event, cx) => this.pressBoard(event, cx))
        .on_mouse_down("middle", (event, cx) => this.pressPan(event, cx))
        .on_window_mouse_move((event, cx) => this.moved(event, cx))
        .on_window_mouse_up("left", (event, cx) => this.released(event, cx))
        .on_window_mouse_up("middle", (event, cx) => this.released(event, cx))
        .on_key_up((event, cx) => {
          if (event.key === "space" && this.spaceHeld) {
            this.spaceHeld = false;
            cx.notify();
          }
        });
    }

    nodeEvents(el, node) {
      return el.on_mouse_down("left", (event, cx) => {
        cx.stop_propagation();
        this.pressNode(node.id, event, cx);
      });
    }

    labelEvents(el, edge) {
      return el.on_mouse_down("left", (event, cx) => {
        cx.stop_propagation();
        this.pressEdge(edge.id, event, cx);
      });
    }

    drawKind() {
      return this.tool === "shape" ? this.shapeKind : DRAW_KIND[this.tool] ?? null;
    }

    world(point) {
      return toWorld(point, this.camera ?? this.lastScene.camera);
    }

    pressBoard(event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      this.handle?.focus();
      if (!this.lastScene) return;
      this.finishEditing(cx);
      const point = this.local(event);
      const world = this.world(point);
      if (this.tool === "hand" || this.spaceHeld) {
        this.select();
        this.startPan(point);
      } else if (this.drawKind() && this.canEdit()) {
        this.select();
        this.drawing = { kind: this.drawKind(), from: world, to: world };
      } else if (this.tool === "file" && this.canEdit()) {
        this.addFile(world, cx);
      } else if (this.tool === "link" && this.canEdit()) {
        this.addLink(world, cx);
      } else if (this.tool === "select") {
        const route = nearestRoute(this.lastScene.routes, world, this.lastScene.camera.z);
        if (route) {
          this.pressEdge(route.edge.id, event, cx);
          return;
        }
        if (event.click_count >= 2 && this.canEdit()) {
          this.addDrawn("note", world, null, cx);
          return;
        }
        const add = Boolean(event.modifiers?.shift);
        if (!add) this.select();
        this.startMarquee(point, add);
      }
      cx.notify();
    }

    pressNode(id, event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      this.handle?.focus();
      const point = this.local(event);
      const editing = this.editing?.id === id;
      if (!editing) this.finishEditing(cx);
      if (this.tool === "hand" || this.spaceHeld) {
        this.startPan(point);
        cx.notify();
        return;
      }
      if (editing) return;
      if (this.tool === "arrow" && this.canEdit()) {
        this.startPull(id, nearestSide(this.lastScene.boxes[id], this.world(point)), point, cx);
        return;
      }
      if (this.tool !== "select") {
        this.pressBoard(event, cx);
        return;
      }
      if (event.modifiers?.shift) {
        this.select(this.sel.nodes.includes(id) ? this.sel.nodes.filter((one) => one !== id) : [...this.sel.nodes, id]);
        this.publishSelection?.();
        cx.notify();
        return;
      }
      if (event.click_count >= 2) {
        this.openNode(id, cx);
        return;
      }
      if (!(this.sel.nodes.length > 1 && this.sel.nodes.includes(id))) this.select([id]);
      this.publishSelection?.();
      if (this.canEdit()) this.startDrag(id, dragSet(this.doc.model, this.sel.nodes, this.lastScene.boxes), point);
      cx.notify();
    }

    pressGroupTitle(id, event, cx) {
      if (event.click_count >= 2 && this.canEdit()) {
        this.select([id]);
        this.editLabel(id, cx);
        return;
      }
      this.pressNode(id, event, cx);
    }

    pressEdge(id, event, cx) {
      this.handle?.focus();
      this.finishEditing(cx);
      this.select([], id);
      this.publishSelection?.();
      if (event.click_count >= 2 && this.canEdit()) this.editEdgeLabel(id, cx);
      cx.notify();
    }

    pressHandle(id, side, event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      this.handle?.focus();
      if (this.canEdit()) this.startPull(id, side, this.local(event), cx);
    }

    pressCorner(id, corner, event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      this.handle?.focus();
      if (!this.canEdit()) return;
      this.resize = { id, corner, from: this.lastScene.boxes[id], pointer: this.local(event), box: this.lastScene.boxes[id] };
      cx.notify();
    }

    startPull(id, side, point, cx) {
      this.select([id]);
      this.pull = { from: id, fromSide: side, point, target: null, toSide: null, refused: null, screen: null };
      this.pullTo(point);
      cx.notify();
    }

    pullTo(point) {
      const scene = this.lastScene;
      const world = this.world(point);
      const hit = nodeAt(this.doc.model, world, scene.boxes);
      const pull = this.pull;
      const target = hit === pull.from ? null : hit;
      pull.point = point;
      pull.target = target;
      pull.toSide = target ? nearestSide(scene.boxes[target], world) : null;
      pull.refused = connectProblem(pull.from, target);
      const from = toScreen(sidePoint(scene.boxes[pull.from], pull.fromSide), scene.camera);
      const to = target && !pull.refused ? toScreen(sidePoint(scene.boxes[target], pull.toSide), scene.camera) : point;
      pull.screen = curveBetween(from, pull.fromSide, to, target && !pull.refused ? pull.toSide : null);
      this.refusal = pull.refused ? { text: pull.refused, at: point } : null;
    }

    movedBox(id) {
      if (this.resize?.id === id) return this.resize.box;
      return this.dragging(id);
    }

    marqueeHits(rect, scene) {
      return { nodes: marqueeIds(this.doc.model, rect, scene.boxes) };
    }

    dragBoxes(scene) {
      return scene.boxes;
    }

    gesture() {
      return Boolean(this.pan || this.drag || this.marquee || this.pull || this.resize || this.drawing);
    }

    moved(event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      if (!this.gesture()) return;
      const point = this.local(event);
      if (event.pressed_button !== (this.pan?.button ?? "left")) {
        this.finishPointer(point, cx, true);
        return;
      }
      if (this.marquee) this.moveMarquee(point, cx);
      else if (this.pan) this.movePan(point, cx);
      else if (this.drag) this.moveDrag(point, cx);
      else {
        if (this.pull) this.pullTo(point);
        if (this.drawing) this.drawing.to = this.world(point);
        if (this.resize) {
          const z = (this.camera ?? this.lastScene.camera).z;
          this.resize.box = resizedBox(this.resize.from, this.resize.corner, (point.x - this.resize.pointer.x) / z, (point.y - this.resize.pointer.y) / z);
        }
        cx.notify();
      }
    }

    released(event, cx) {
      if (!this.gesture()) return;
      this.finishPointer(this.local(event), cx, false);
    }

    finishPointer(point, cx, cancel) {
      const { drag, pull, resize, drawing, marquee } = this;
      this.pan = null;
      this.drag = null;
      this.pull = null;
      this.resize = null;
      this.drawing = null;
      this.marquee = null;
      this.guideLines = null;
      this.refusal = null;
      if (marquee) this.publishSelection?.();
      if (!cancel && drag?.moved) this.moveSelection(drag, cx);
      if (!cancel && resize && resize.box !== resize.from) this.resizeTo(resize.id, resize.box, cx);
      if (!cancel && pull) this.dropPull(pull, point, cx);
      if (!cancel && drawing) this.addDrawn(drawing.kind, drawing.from, rectOf(drawing.from, drawing.to), cx);
      cx.notify();
    }

    drawnBox() {
      if (!this.drawing) return null;
      const box = rectOf(this.drawing.from, this.drawing.to);
      return DRAWN.includes(this.drawing.kind) ? boxAt(this.drawing.kind, this.drawing.from, box) : null;
    }
  };
