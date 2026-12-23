import { exec, run, setShared, writeTextFile } from "herdr";
import { folderOf, nameOf, isWinPath } from "../../lib/paths.js";
import { CHANGE_KEY, changeResult, copyParts, DUPLICATE, MAKE_FOLDER, MAKE_ROOM, MOVE, TRASH, MAKE_ROOM_PS, MAKE_FOLDER_PS, MOVE_PS, DUPLICATE_PS, TRASH_PS } from "./logic.js";
import { PS_PREFIX } from "../../lib/powershell.js";

const EDITOR = null;

const app = (path) => exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_PREFIX + `Invoke-Item '${path.replace(/'/g, "''")}'`]).catch(() => {});

const psShell = (script) =>
  exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_PREFIX + script]).then(changeResult, () => ({ error: true }));

const shell2 = (posix, windows, ...args) => {
  if (isWinPath(args[0])) return psShell(windows);
  return exec("sh", ["-c", posix, "sh", ...args]).then(changeResult, () => ({ error: true }));
};

export const editorName = () => EDITOR?.name ?? null;

export function openInEditor(path) {
  if (isWinPath(path)) return app(path);
  const [command, ...rest] = EDITOR?.argv ?? ["open"];
  exec(command, [...rest, path]).catch(() => {});
}

export function openWithApp(path) {
  if (isWinPath(path)) return app(path);
  exec("open", [path]).catch(() => {});
}

export function reveal(path) {
  if (isWinPath(path)) {
    return exec("explorer.exe", ["/select," + path.replace(/\//g, "\\")]).catch(() => {});
  }
  exec("open", ["-R", path]).catch(() => {});
}

export function newTerminal(folder) {
  run("terminal.open", { folder, place: "tab" });
}

const shell = (script, ...args) => exec("sh", ["-c", script, "sh", ...args]).then(changeResult, () => ({ error: true }));

export async function makeFile(path) {
  const room = await shell2(MAKE_ROOM, MAKE_ROOM_PS(path), path);
  if (!room.ok) return room;
  try {
    await writeTextFile(path, "", null);
    return { ok: true, path };
  } catch {
    return { error: true };
  }
}

export async function makeFolder(path) {
  const made = await shell2(MAKE_FOLDER, MAKE_FOLDER_PS(path), path);
  return made.ok ? { ok: true, path } : made;
}

export async function movePath(from, to) {
  const moved = await shell2(MOVE, MOVE_PS(from, to), from, to);
  return moved.ok ? { ok: true, path: to } : moved;
}

export function duplicate(path, dir) {
  const { stem, extension } = copyParts(nameOf(path), dir);
  return shell2(DUPLICATE, DUPLICATE_PS(path, folderOf(path), stem, extension), path, folderOf(path), stem, extension);
}

export async function trash(path) {
  const gone = await shell2(TRASH, TRASH_PS(path), path);
  return gone.ok ? { ok: true, path: null } : { error: true };
}

export function announce(root, from, to) {
  setShared(CHANGE_KEY, { at: Date.now(), root, from, to });
}
