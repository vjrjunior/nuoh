import { div } from "gpui-kit";
import { h_flex, InputState, v_flex } from "gpui-base";
import { closeOverlay, theme } from "herdr";
import { TEXT, button, input, refusal } from "../../kit/kit.js";
import { folderOf, isWinPath, nameOf } from "../../lib/paths.js";
import { announce, makeFile, makeFolder, movePath } from "./actions.js";
import { cleanName, nameProblem, stemRange } from "./logic.js";

export const NAME_DIALOG = { width: 340, height: 184 };

const TITLE = { file: "New file", folder: "New folder", rename: "Rename" };
const DONE = { file: "Create", folder: "Create", rename: "Rename" };

export class NameDialog {
  constructor(given, cx) {
    this.given = given;
    this.problem = null;
    this.busy = false;
    const old = given.action === "rename" ? nameOf(given.path) : "";
    this.input = InputState.new({ value: old, placeholder: given.action === "folder" ? "Folder name" : given.action === "file" ? "File name" : "Name" });
    if (old) this.input.set_selected_range(stemRange(old, Boolean(given.dir)));
    this.input.on("change", (_event, cx) => {
      this.problem = null;
      cx.notify();
    });
    this.input.on("submit", (_event, cx) => this.submit(cx));
    this.handle = cx.focus_handle();
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
  }

  where() {
    const { root, folder } = this.given;
    const inside = folder === root ? "" : folder.slice(root.replace(/\/+$/, "").length + 1);
    return inside ? `in ${nameOf(root)}/${inside}` : `in ${nameOf(root)}`;
  }

  submit(cx) {
    if (this.busy) return;
    const { action, folder, path, root, overlay } = this.given;
    const typed = this.input.value();
    const windows = isWinPath(folder);
    const name = cleanName(windows ? typed.replace(/\\/g, "/") : typed);
    this.problem = nameProblem(name, { nested: action !== "rename", windows });
    if (this.problem) return cx.notify();
    const target = `${folder.replace(/\/+$/, "")}/${name}`;
    if (action === "rename" && target === path) return closeOverlay(overlay);
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const made = action === "file" ? await makeFile(target) : action === "folder" ? await makeFolder(target) : await movePath(path, target);
      this.busy = false;
      if (made.taken) this.problem = `"${name}" is already ${this.where()}`;
      else if (!made.ok) this.problem = action === "rename" ? `Couldn't rename "${nameOf(path)}"` : `Couldn't create "${name}"`;
      if (!made.ok) return cx.notify();
      announce(root, action === "rename" ? path : null, target);
      closeOverlay(overlay);
    });
  }

  render() {
    const t = theme();
    const { action, overlay } = this.given;
    const empty = !this.input.value().trim();
    return v_flex()
      .id("files-name")
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        if (event.key !== "escape") return;
        cx.stop_propagation();
        closeOverlay(overlay);
      })
      .size_full()
      .p(16)
      .gap(12)
      .bg(t.popover)
      .text_color(t.foreground)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(div().flex_none().text_size(TEXT.title).font_semibold().child(TITLE[action] ?? "Name"))
          .child(div().flex_1().min_w(0).truncate().text_size(TEXT.sm).text_color(t.dim).child(this.where()))
          .child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child("Esc")),
      )
      .child(input(this.input, t))
      .child(this.problem ? refusal(this.problem, t) : div().h(22).flex_none())
      .child(
        h_flex()
          .gap(8)
          .justify_end()
          .child(button("files-name-cancel", { label: "Cancel", onClick: () => closeOverlay(overlay) }, t))
          .child(button("files-name-done", { label: DONE[action] ?? "Save", variant: "primary", disabled: empty, loading: this.busy, onClick: (cx) => this.submit(cx) }, t)),
      );
  }
}

export function nameProps(action, { root, path, dir }) {
  const folder = dir && action !== "rename" ? path : folderOf(path);
  return { role: "name", action, root, folder, path, dir: Boolean(dir) };
}
