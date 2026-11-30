import { notify } from "herdr";
import { nodeKind, webhookSecret } from "../../lib/workflow.js";
import { boxesOf, freeSpot, LABEL, PORT_Y, toWorld } from "./canvas.js";
import { addNode, addNote, alignNodes, answerText, disconnect, duplicateNodes, duplicateNotes, groupNodes, parseAnswer, removeNodes, removeNotes, renameGroup, renameNode, setAgent, setField, setLocked, setLoopMax, setNote, setWorktree, ungroupNodes } from "./editor.js";
import { fieldsOf } from "./fields.js";

export const withEdits = (Base) =>
  class extends Base {
    select(nodes = [], edge = null, notes = []) {
      this.sel = { node: nodes.length === 1 && !notes.length ? nodes[0] : null, edge, nodes, notes };
      if (this.history && this.history.node !== this.sel.node) this.history = null;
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

    finishGroupRename(cx) {
      const id = this.renamingGroup;
      if (!id) return;
      this.renamingGroup = null;
      this.commit(renameGroup(this.doc.workflow, id, this.groupState.value()), cx);
      this.handle?.focus();
      cx.notify();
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
      const made = addNode(this.doc.workflow, kind, at, menu?.link ?? null, { folder: this.focusedFolder(), secret: webhookSecret() });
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
      const made = duplicateNodes(this.doc.workflow, id != null ? [id] : this.sel.nodes, () => webhookSecret());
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

    setWorktree(on, cx) {
      this.commit(setWorktree(this.doc.workflow, on), cx);
      if (on) this.field(this.doc.workflow.nodes.find((one) => nodeKind(one) === "start")?.id, "worktree")?.focus();
    }
  };
