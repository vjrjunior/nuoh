import { exec, run, setShared, writeTextFile } from "herdr";
import { folderOf, isWinPath, nameOf } from "../../lib/paths.js";
import { powershell } from "../../lib/powershell.js";
import {
  CHANGE_KEY,
  changeResult,
  copyParts,
  DUPLICATE,
  DUPLICATE_PS,
  MAKE_FOLDER,
  MAKE_FOLDER_PS,
  MAKE_ROOM,
  MAKE_ROOM_PS,
  MOVE,
  MOVE_PS,
  OPEN_IN_PS,
  OPEN_PS,
  REVEAL_PS,
  TRASH,
  TRASH_PS,
} from "./logic.js";

const EDITOR = null;

const start = (script) => exec(...powershell(script)).catch(() => {});

export const editorName = () => EDITOR?.name ?? null;

export function openInEditor(path) {
  if (isWinPath(path)) return start(EDITOR ? OPEN_IN_PS(EDITOR.argv, path) : OPEN_PS(path));
  const [command, ...rest] = EDITOR?.argv ?? ["open"];
  exec(command, [...rest, path]).catch(() => {});
}

export function openWithApp(path) {
  if (isWinPath(path)) return start(OPEN_PS(path));
  exec("open", [path]).catch(() => {});
}

export function reveal(path) {
  if (isWinPath(path)) return start(REVEAL_PS(path));
  exec("open", ["-R", path]).catch(() => {});
}

export function newTerminal(folder) {
  run("terminal.open", { folder, place: "tab" });
}

const shell = (posix, windows, ...args) =>
  (isWinPath(args[0]) ? exec(...powershell(windows(...args))) : exec("sh", ["-c", posix, "sh", ...args])).then(changeResult, () => ({ error: true }));

export async function makeFile(path) {
  const room = await shell(MAKE_ROOM, MAKE_ROOM_PS, path);
  if (!room.ok) return room;
  try {
    await writeTextFile(path, "", null);
    return { ok: true, path };
  } catch {
    return { error: true };
  }
}

export async function makeFolder(path) {
  const made = await shell(MAKE_FOLDER, MAKE_FOLDER_PS, path);
  return made.ok ? { ok: true, path } : made;
}

export async function movePath(from, to) {
  const moved = await shell(MOVE, MOVE_PS, from, to);
  return moved.ok ? { ok: true, path: to } : moved;
}

export function duplicate(path, dir) {
  const { stem, extension } = copyParts(nameOf(path), dir);
  return shell(DUPLICATE, DUPLICATE_PS, path, folderOf(path), stem, extension);
}

export async function trash(path) {
  const gone = await shell(TRASH, TRASH_PS, path);
  return gone.ok ? { ok: true, path: null } : { error: true };
}

export function announce(root, from, to) {
  setShared(CHANGE_KEY, { at: Date.now(), root, from, to });
}
