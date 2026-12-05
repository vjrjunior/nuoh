import { div } from "gpui-kit";
import { v_flex, h_flex, InputState } from "gpui-base";
import { props, theme, shared, setShared, closeOverlay, openOverlay } from "herdr";
import { createFolder, deleteFolder, fileUnit, folderOf, newFolderId, nextColor, pinFolder, readFolders, readPins, recolorFolder, renameFolder } from "./folders.js";
import { PALETTE, paint } from "../../lib/space-colors.js";
import { CONTROL, MENU_ITEM, TEXT, button, confirmButton, input, menuItem, swatch } from "../../kit/kit.js";
import { cleanupView, startCleanup } from "./cleanup.js";

export const FOLDERS = "spaces.folders";
export const PINS = "spaces.pinned";
export const FOLDER_MENU = { width: 220, height: 157 };
export const NAME_DIALOG = { width: 340, height: 180 };
const PAD = 4;
const TITLE = 24;
const SEPARATOR = 9;

export function movePopupHeight(count, inFolder) {
  return PAD * 2 + TITLE + (count + 1 + (inFolder ? 1 : 0)) * (MENU_ITEM + 1) + (inFolder ? SEPARATOR : 0);
}

export const readState = () => readFolders(shared(FOLDERS));

export const readPinned = () => readPins(shared(PINS));

export function saveState(before, after) {
  if (after !== before) setShared(FOLDERS, after);
}

export function openNameDialog(extra) {
  openOverlay({ mod: "spaces-tree", kind: "dialog", width: NAME_DIALOG.width, height: NAME_DIALOG.height, props: { role: "name", ...extra } });
}

export function startPopup(view, cx) {
  const p = props() ?? {};
  view.overlay = p.overlay ?? null;
  view.handle = cx.focus_handle();
  if (view.role === "cleanup") return startCleanup(view, cx);
  if (view.role === "color") {
    view.handle.focus();
    cx.timer.after(300, () => view.handle.focus());
    return;
  }
  if (view.role !== "name") return;
  const state = readState();
  const folder = state.folders.find((known) => known.id === p.folder) ?? null;
  view.color = folder?.color ?? nextColor(state);
  view.input = InputState.new({ value: folder?.name ?? "", placeholder: "Folder name" });
  if (folder) view.input.set_selected_range({ start: 0, end: folder.name.length });
  view.input.on("change", (_e, cx) => cx.notify());
  view.input.on("submit", () => saveName(view));
  view.input.focus();
  cx.timer.after(600, () => view.input.focus());
}

function closePopup(view) {
  closeOverlay(view.overlay ?? props()?.overlay);
}

function saveName(view) {
  const name = view.input.value().trim();
  if (!name) return;
  const state = readState();
  const p = props() ?? {};
  const folder = state.folders.find((known) => known.id === p.folder);
  const next = folder ? recolorFolder(renameFolder(state, folder.id, name), folder.id, view.color) : createFolder(state, { id: newFolderId(Date.now()), name, color: view.color, unit: p.unit });
  saveState(state, next);
  closePopup(view);
}

function separator(t) {
  return div().flex_none().mx(4).my(4).h(1).bg(t.border);
}

function colorSwatch(id, color, current, onClick, t) {
  return swatch(id, { fill: paint(color, t), selected: current, onClick }, t);
}

function moveView(view, t) {
  const { unit, name } = props() ?? {};
  const state = readState();
  const current = folderOf(state, unit);
  const file = (id) => {
    saveState(state, fileUnit(state, unit, id));
    closePopup(view);
  };
  return v_flex()
    .id("folders-popup")
    .size_full()
    .p(PAD)
    .gap(1)
    .bg(t.popover)
    .child(div().h(TITLE).flex_none().px(8).pt(6).text_size(TEXT.xs).text_color(t.unknown).truncate().child(`MOVE TO FOLDER · ${String(name ?? "").toUpperCase()}`))
    .children(state.folders.map((folder) => menuItem(`move-${folder.id}`, { dot: paint(folder.color, t), label: folder.name, check: folder.id === current, onClick: () => file(folder.id) }, t)))
    .child(
      menuItem(
        "move-new",
        {
          icon: "plus",
          label: "New folder…",
          onClick: () => {
            closePopup(view);
            openNameDialog({ unit });
          },
        },
        t,
      ),
    )
    .when(Boolean(current), (el) => el.child(separator(t)).child(menuItem("move-out", { icon: "x", label: "Remove from folder", onClick: () => file(null) }, t)));
}

function folderView(view, t) {
  const id = props()?.folder;
  const state = readState();
  const folder = state.folders.find((known) => known.id === id);
  if (!folder) return v_flex().id("folder-popup").size_full();
  return v_flex()
    .id("folder-popup")
    .size_full()
    .p(PAD)
    .gap(1)
    .bg(t.popover)
    .child(
      h_flex()
        .h(CONTROL.large)
        .flex_none()
        .px(4)
        .gap(6)
        .items_center()
        .children(PALETTE.map((color) => colorSwatch(`folder-color-${color}`, color, folder.color === color, () => saveState(state, recolorFolder(state, folder.id, color)), t))),
    )
    .child(separator(t))
    .child(
      menuItem(
        "folder-pin",
        {
          icon: folder.pinned ? "pin-off" : "pin",
          label: folder.pinned ? "Unpin folder" : "Pin folder",
          onClick: () => {
            saveState(state, pinFolder(state, folder.id));
            closePopup(view);
          },
        },
        t,
      ),
    )
    .child(
      menuItem(
        "folder-rename",
        {
          icon: "folder",
          label: "Rename…",
          onClick: () => {
            closePopup(view);
            openNameDialog({ folder: folder.id });
          },
        },
        t,
      ),
    )
    .child(separator(t))
    .child(
      confirmButton(
        "folder-delete",
        {
          label: "Delete folder",
          armedLabel: "Delete, keep its spaces",
          icon: "x",
          variant: "ghost",
          size: "md",
          full: true,
          armed: view.armed ?? null,
          onArm: (cx, token) => {
            view.armed = token;
            cx.notify();
          },
          onDisarm: (cx, token) => {
            if (view.armed !== token) return;
            view.armed = null;
            cx.notify();
          },
          onConfirm: () => {
            saveState(state, deleteFolder(state, folder.id));
            closePopup(view);
          },
        },
        t,
      ),
    );
}

function nameView(view, t) {
  const renaming = readState().folders.some((known) => known.id === props()?.folder);
  const empty = !view.input.value().trim();
  return v_flex()
    .id("name-dialog")
    .when(Boolean(view.handle), (el) => el.track_focus(view.handle))
    .on_key_down((event, cx) => {
      if (event.key !== "escape") return;
      cx.stop_propagation();
      closePopup(view);
    })
    .size_full()
    .p(16)
    .gap(12)
    .bg(t.popover)
    .text_color(t.foreground)
    .child(
      h_flex()
        .items_center()
        .child(div().flex_1().text_size(TEXT.title).font_semibold().child(renaming ? "Rename folder" : "New folder"))
        .child(div().text_size(TEXT.sm).text_color(t.dim).child("Esc")),
    )
    .child(input(view.input, t))
    .child(
      h_flex()
        .gap(6)
        .children(
          PALETTE.map((color) =>
            colorSwatch(
              `name-color-${color}`,
              color,
              view.color === color,
              (cx) => {
                view.color = color;
                cx.notify();
              },
              t,
            ),
          ),
        ),
    )
    .child(
      h_flex()
        .gap(8)
        .justify_end()
        .child(button("name-cancel", { label: "Cancel", onClick: () => closePopup(view) }, t))
        .child(button("name-save", { label: renaming ? "Save" : "Create", variant: "primary", disabled: empty, onClick: () => saveName(view) }, t)),
    );
}

export function renderPopup(view) {
  const t = theme();
  if (view.role === "name") return nameView(view, t);
  if (view.role === "folder") return folderView(view, t);
  if (view.role === "color") return colorView(view, t);
  if (view.role === "cleanup") return cleanupView(view, t);
  return moveView(view, t);
}

const COLORS = "space.colors";

function pickColor(view, color) {
  const { space } = props() ?? {};
  if (!space) return;
  setShared(COLORS, { ...(shared(COLORS) ?? {}), [space]: color });
  closePopup(view);
}

function colorView(view, t) {
  const p = props() ?? {};
  view.at ??= Math.max(0, PALETTE.indexOf(p.color));
  return v_flex()
    .id("color-popup")
    .when(Boolean(view.handle), (el) => el.track_focus(view.handle))
    .on_key_down((event, cx) => {
      if (event.key === "escape") closePopup(view);
      else if (event.key === "left") view.at = (view.at + PALETTE.length - 1) % PALETTE.length;
      else if (event.key === "right") view.at = (view.at + 1) % PALETTE.length;
      else if (event.key === "enter") pickColor(view, PALETTE[view.at]);
      else return;
      cx.stop_propagation();
      cx.notify();
    })
    .size_full()
    .p(12)
    .gap(10)
    .bg(t.popover)
    .text_color(t.foreground)
    .child(
      h_flex()
        .items_center()
        .child(div().flex_1().text_size(TEXT.lg).font_semibold().child("Color"))
        .child(div().text_size(TEXT.sm).text_color(t.dim).child("Arrows, Enter")),
    )
    .child(h_flex().gap(6).children(PALETTE.map((color, index) => colorSwatch(`space-color-${color}`, color, index === view.at, () => pickColor(view, color), t))));
}
