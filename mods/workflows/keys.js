import { nextCommand } from "herdr";
import { ZOOM } from "../../lib/canvas/geometry.js";
import { nodeKind } from "../../lib/workflow.js";
import { FIELDS } from "./editor.js";

export const withKeys = (Base) =>
  class extends Base {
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
  };
