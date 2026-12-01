import { guides, rectOf, toWorld } from "./geometry.js";

export const MOVE_PX = 4;

export const withPointer = (Base) =>
  class extends Base {
    select(nodes = [], edge = null, notes = []) {
      this.sel = { node: nodes.length === 1 && !notes.length ? nodes[0] : null, edge, nodes, notes };
      this.selectionChanged?.();
    }

    selected() {
      return [...this.sel.nodes, ...this.sel.notes];
    }

    pressPan(event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      const camera = this.camera ?? this.lastScene?.camera;
      if (!camera) return;
      this.pan = { from: this.local(event), camera, button: "middle" };
      cx.notify();
    }

    startPan(point) {
      this.pan = { from: point, camera: this.camera ?? this.lastScene.camera, button: "left" };
    }

    movePan(point, cx) {
      const from = this.pan.camera;
      this.setCamera({ ...from, x: from.x + point.x - this.pan.from.x, y: from.y + point.y - this.pan.from.y }, cx);
    }

    startMarquee(point, add) {
      this.marquee = { from: point, to: point, base: add ? [...this.sel.nodes] : [], baseNotes: add ? [...this.sel.notes] : [] };
    }

    moveMarquee(point, cx) {
      const scene = this.lastScene;
      const camera = this.camera ?? scene.camera;
      this.marquee.to = point;
      const hits = this.marqueeHits(rectOf(toWorld(this.marquee.from, camera), toWorld(point, camera)), scene);
      this.select([...new Set([...this.marquee.base, ...hits.nodes])], null, [...new Set([...this.marquee.baseNotes, ...(hits.notes ?? [])])]);
      cx.notify();
    }

    startDrag(id, ids, point, notes = []) {
      const places = this.lastScene.places;
      this.drag = { id, ids, notes, from: Object.fromEntries(ids.filter((one) => places[one]).map((one) => [one, places[one]])), pointer: point, delta: { x: 0, y: 0 }, exact: {}, moved: false };
    }

    moveDrag(point, cx) {
      const camera = this.camera ?? this.lastScene.camera;
      const dx = point.x - this.drag.pointer.x;
      const dy = point.y - this.drag.pointer.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < MOVE_PX) return;
      this.drag.moved = true;
      const start = this.drag.from[this.drag.id];
      const boxes = start ? this.dragBoxes(this.lastScene) : {};
      const others = Object.entries(boxes)
        .filter(([one]) => !this.drag.from[one])
        .map(([, box]) => box);
      const size = boxes[this.drag.id] ?? { w: 0, h: 0 };
      const guide = start ? guides({ x: start.x + dx / camera.z, y: start.y + dy / camera.z, w: size.w, h: size.h }, others, camera.z) : { dx: 0, dy: 0, lines: [] };
      this.drag.delta = { x: dx / camera.z + guide.dx, y: dy / camera.z + guide.dy };
      this.drag.exact = { x: guide.lines.some((line) => line.axis === "x"), y: guide.lines.some((line) => line.axis === "y") };
      this.guideLines = guide.lines;
      cx.notify();
    }

    dragging(id) {
      const from = this.drag?.moved ? this.drag.from[id] : null;
      return from ? { x: from.x + this.drag.delta.x, y: from.y + this.drag.delta.y } : null;
    }
  };
