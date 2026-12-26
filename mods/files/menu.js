import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, notify, openOverlay, settings, theme } from "herdr";
import { fileIcon } from "../../kit/file-icons.js";
import { CONFIRM_MS, ICON_SIZE, MENU_ITEM, TEXT, menuItem } from "../../kit/kit.js";
import { openCanvas } from "../../lib/open-canvas.js";
import { openMarkdown } from "../../lib/open-markdown.js";
import { announce, duplicate, editorName, newTerminal, openInEditor, reveal, trash } from "./actions.js";
import { isWinPath, nameOf, nativePath } from "../../lib/paths.js";
import { kindOfFile, menuItems, TRASH_ARMED } from "./logic.js";
import { NAME_DIALOG, nameProps } from "./name.js";

export const MENU_WIDTH = 240;
const PAD = 5;
const TITLE = 26;
const ROW = MENU_ITEM;
const NAMED = { "new-file": "file", "new-folder": "folder", rename: "rename" };

export const menuHeight = (count) => PAD * 2 + TITLE + count * ROW;

export function itemsFor(path, dir, root = false, remote = false) {
  return menuItems({ dir, root, remote, windows: isWinPath(path), markdown: !dir && kindOfFile(path) === "markdown", canvas: !dir && kindOfFile(path) === "canvas", editor: editorName() });
}

export class FileMenu {
  constructor(given, cx) {
    this.given = given;
    this.items = itemsFor(given.path, given.dir, Boolean(given.isRoot), Boolean(given.on));
    this.at = 0;
    this.armed = null;
    this.busy = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  run(item, cx) {
    const { path, relative, pane, overlay } = this.given;
    if (this.busy) return;
    if (NAMED[item.id]) return this.askName(NAMED[item.id]);
    if (item.id === "trash") return this.trash(cx);
    if (item.id === "duplicate") return this.change(cx, () => duplicate(path, Boolean(this.given.dir)), "Couldn't duplicate");
    closeOverlay(overlay);
    if (item.id === "open") openMarkdown(path, { pane, ...(this.given.on ? { on: this.given.on } : {}) });
    else if (item.id === "canvas") openCanvas(path);
    else if (item.id === "editor") openInEditor(path);
    else if (item.id === "terminal") newTerminal(path);
    else if (item.id === "reveal") reveal(path);
    else if (item.id === "copy") cx.write_to_clipboard(nativePath(path));
    else if (item.id === "copy-relative") cx.write_to_clipboard(relative);
  }

  askName(action) {
    closeOverlay(this.given.overlay);
    openOverlay({ mod: "files", kind: "dialog", width: NAME_DIALOG.width, height: NAME_DIALOG.height, props: nameProps(action, this.given) });
  }

  trash(cx) {
    if (!this.armed) {
      const token = {};
      this.armed = token;
      cx.timer.after(CONFIRM_MS, (cx) => {
        if (this.armed !== token) return;
        this.armed = null;
        cx.notify();
      });
      return cx.notify();
    }
    this.armed = null;
    this.change(cx, () => trash(this.given.path), "Couldn't move to the Trash");
  }

  change(cx, work, failed) {
    const { path, root, overlay } = this.given;
    this.busy = true;
    cx.notify();
    cx.spawn(async () => {
      const done = await work();
      if (done.ok) announce(root, done.path === null ? path : null, done.path ?? null);
      else notify({ title: failed, body: nameOf(path), level: "error" });
      closeOverlay(overlay);
    });
  }

  render() {
    const t = theme();
    const { path, relative, dir, open, overlay } = this.given;
    return v_flex()
      .id("files-menu")
      .size_full()
      .p(PAD)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((event, cx) => {
        const count = this.items.length;
        if (event.key === "escape") closeOverlay(overlay);
        else if (event.key === "down") this.at = (this.at + 1) % count;
        else if (event.key === "up") this.at = (this.at + count - 1) % count;
        else if (event.key === "enter") return this.run(this.items[this.at], cx);
        cx.notify();
      })
      .child(
        h_flex()
          .h(TITLE)
          .flex_none()
          .px(8)
          .gap(6)
          .items_center()
          .text_size(TEXT.sm)
          .text_color(t.dim)
          .child(image(fileIcon(relative || path, { dir, open, light: settings().dark === false })).size(ICON_SIZE.md).flex_none())
          .child(div().flex_1().min_w(0).truncate().child(nameOf(path))),
      )
      .children(
        this.items.map((item, index) =>
          menuItem(
            `files-menu-${item.id}`,
            {
              icon: item.icon,
              label: item.id === "trash" && this.armed ? TRASH_ARMED : item.label,
              danger: Boolean(item.danger),
              selected: index === this.at || (item.id === "trash" && Boolean(this.armed)),
              disabled: this.busy,
              onClick: (cx) => this.run(item, cx),
            },
            t,
          ),
        ),
      );
  }
}
