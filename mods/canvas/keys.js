import { nextCommand } from "herdr";
import { ZOOM } from "../../lib/canvas/geometry.js";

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
      else this.orderEdit?.(command, cx);
    }

    key(event, cx) {
      const key = event.key;
      const mods = event.modifiers ?? {};
      if (this.keyEdit?.(event, cx)) return;
      if (typeof this.handle?.is_focused === "function" && !this.handle.is_focused()) return;
      if (mods.platform) return;
      if (key === "space") {
        if (!this.spaceHeld) {
          this.spaceHeld = true;
          cx.notify();
        }
        return;
      }
      if (key === "!" || (mods.shift && key === "1")) this.fitView(cx);
    }
  };
