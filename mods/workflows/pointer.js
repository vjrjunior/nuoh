import { NODE_WIDTH } from "../../kit/kit.js";
import { nodeKind } from "../../lib/workflow.js";
import { boxesOf, noteBoxes, simplify, guides, hitEdge, inPort, LABEL, PORT_Y, rectOf, toWorld, touching } from "./canvas.js";
import { connect, connectProblem, moveNotes, placeAll } from "./editor.js";

const MOVE_PX = 4;
const PORT_REACH = 18;

export const withPointer = (Base) =>
  class extends Base {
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
        const guide = start ? guides({ x: start.x + dx / camera.z, y: start.y + dy / camera.z, w: NODE_WIDTH, h: scene.heights[this.drag.id] ?? 0 }, others, camera.z) : { dx: 0, dy: 0, lines: [] };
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
        const inside = world.x >= place.x && world.x <= place.x + NODE_WIDTH && world.y >= place.y && world.y <= place.y + (scene.heights[node.id] ?? 0);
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
      const start = nodeKind(node) === "condition" ? { x: place.x + NODE_WIDTH, y: toWorld(point, this.camera ?? this.lastScene.camera).y } : { x: place.x + NODE_WIDTH, y: place.y + LABEL + PORT_Y };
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
  };
