import * as fs from "fs/promises";
import { div } from "gpui-kit";
import { InputState, h_flex } from "gpui-base";
import { notify, readTextFile, writeTextFile } from "herdr";
import { button, input, pill, viewTile } from "../../kit/kit.js";
import { folderOf } from "../../lib/paths.js";
import { boardName, slug } from "./logic.js";
import { showBoard, viewState } from "./state.js";

export const withBar = (Base) =>
  class extends Base {
    band(t) {
      const file = this.shownFile();
      return h_flex()
        .id("canvas-bar")
        .size_full()
        .min_w(0)
        .pl(12)
        .pr(2)
        .gap(10)
        .items_center()
        .child(viewTile("shapes", t))
        .child(pill("canvas-switch", { icon: "list", label: `All canvases · ${this.boards.length}`, chevron: true, tooltip: "Canvases", onClick: () => this.openList() }, t))
        .when(file != null, (el) => el.child(this.titleField(file, t)))
        .child(div().flex_1())
        .children(this.bandActions?.(t) ?? [])
        .child(button("canvas-new", { label: "New canvas", icon: "plus", variant: "primary", size: "sm", stop: true, onClick: () => this.openNew() }, t));
    }

    titleField(file, t) {
      if (this.titleState && this.titleFor === file) return div().w(260).flex_none().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(input(this.titleState, t, { height: 28 }));
      return div()
        .id("canvas-title")
        .min_w(0)
        .max_w(320)
        .truncate()
        .text_size(17)
        .font_semibold()
        .text_color(t.foreground)
        .hover((s) => s.text_color(t.accent))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.startTitle(file, cx))
        .child(boardName(file));
    }

    startTitle(file, cx) {
      this.titleFor = file;
      this.titleState?.release();
      this.titleState = InputState.new({ value: boardName(file), placeholder: "Canvas name" });
      const done = (cx) => this.finishTitle(cx);
      this.titleState.on("submit", (_e, cx) => done(cx));
      this.titleState.on("blur", (_e, cx) => done(cx));
      this.titleState.focus();
      cx.notify();
    }

    finishTitle(cx) {
      const state = this.titleState;
      const file = this.titleFor;
      if (!state) return;
      const title = state.value().trim();
      this.titleState = null;
      this.titleFor = null;
      state.release();
      cx.notify();
      if (!title || !file) return;
      const next = `${folderOf(file)}/${slug(title)}.canvas`;
      if (next === file) return;
      cx.spawn(async (cx) => {
        try {
          if (await fs.exists(next)) throw new Error(`${slug(title)}.canvas is already there`);
          const text = await readTextFile(file);
          if (text == null) throw new Error("the file is not there");
          await writeTextFile(next, text, null);
          await fs.unlink(file);
          showBoard(next, { recent: (viewState().recent ?? []).includes(file) });
        } catch (error) {
          notify({ title: "Canvas", body: `Could not rename it: ${error?.message ?? error}`, level: "error" });
        }
        cx.notify();
      });
    }
  };
