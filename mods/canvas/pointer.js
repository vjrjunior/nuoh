export const withBoardPointer = (Base) =>
  class extends Base {
    boardEvents(el) {
      return el
        .when(this.tool === "hand" || this.spaceHeld || this.pan != null, (el) => (this.pan ? el.cursor_grabbing() : el.cursor_grab()))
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

    pressBoard(event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      this.handle?.focus();
      if (!this.lastScene) return;
      this.select();
      this.startPan(this.local(event));
      cx.notify();
    }

    gesture() {
      return Boolean(this.pan);
    }

    moved(event, cx) {
      if (event.bounds) this.origin = { x: event.bounds.x, y: event.bounds.y };
      if (!this.gesture()) return;
      const point = this.local(event);
      if (event.pressed_button !== (this.pan?.button ?? "left")) {
        this.finishPointer(point, cx, true);
        return;
      }
      this.movePointer(point, cx);
    }

    movePointer(point, cx) {
      if (this.pan) this.movePan(point, cx);
    }

    released(event, cx) {
      if (!this.gesture()) return;
      this.finishPointer(this.local(event), cx, false);
    }

    finishPointer(_point, cx) {
      this.pan = null;
      cx.notify();
    }
  };
