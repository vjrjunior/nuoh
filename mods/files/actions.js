import { exec, run, setShared, writeTextFile } from "herdr";
import { folderOf, nameOf } from "../../lib/paths.js";
import { CHANGE_KEY, changeResult, copyParts, DUPLICATE, MAKE_FOLDER, MAKE_ROOM, MOVE, TRASH } from "./logic.js";

const EDITOR = null;

export const editorName = () => EDITOR?.name ?? null;

export function openInEditor(path) {
  const [command, ...rest] = EDITOR?.argv ?? ["open"];
  exec(command, [...rest, path]).catch(() => {});
}

export function openWithApp(path) {
  exec("open", [path]).catch(() => {});
}

export function reveal(path) {
  exec("open", ["-R", path]).catch(() => {});
}

export function newTerminal(folder) {
  run("terminal.open", { folder, place: "tab" });
}

const shell = (script, ...args) => exec("sh", ["-c", script, "sh", ...args]).then(changeResult, () => ({ error: true }));

export async function makeFile(path) {
  const room = await shell(MAKE_ROOM, path);
  if (!room.ok) return room;
  try {
    await writeTextFile(path, "", null);
    return { ok: true, path };
  } catch {
    return { error: true };
  }
}

export async function makeFolder(path) {
  const made = await shell(MAKE_FOLDER, path);
  return made.ok ? { ok: true, path } : made;
}

export async function movePath(from, to) {
  const moved = await shell(MOVE, from, to);
  return moved.ok ? { ok: true, path: to } : moved;
}

export function duplicate(path, dir) {
  const { stem, extension } = copyParts(nameOf(path), dir);
  return shell(DUPLICATE, path, folderOf(path), stem, extension);
}

export async function trash(path) {
  const gone = await shell(TRASH, path);
  return gone.ok ? { ok: true, path: null } : { error: true };
}

export function announce(root, from, to) {
  setShared(CHANGE_KEY, { at: Date.now(), root, from, to });
}
