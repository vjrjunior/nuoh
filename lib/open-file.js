import { exec, notify, run, setShared } from "herdr";
import { openCanvas } from "./open-canvas.js";
import { lineOf, openMarkdown } from "./open-markdown.js";
import { join, kindOfFile, nameOf } from "./paths.js";

const EDITOR = null;
const AFTER_PATH = ["zed", "subl"];
const GOTO_FLAG = ["code", "cursor", "windsurf"];

export const FILES_REQUEST = "files.request";
export const FILES_PANEL = { stack: "panel-body", child: "files" };

export const editorName = () => EDITOR?.name ?? null;

export function editorArgv(argv, path, { line, column } = {}) {
  const command = nameOf(argv[0]);
  if (!lineOf(line) || ![...AFTER_PATH, ...GOTO_FLAG].includes(command)) return [...argv, path];
  const spot = [path, line, ...(lineOf(column) ? [column] : [])].join(":");
  return GOTO_FLAG.includes(command) ? [...argv, "-g", spot] : [...argv, spot];
}

export function openInEditor(path, spot) {
  const [command, ...rest] = editorArgv(EDITOR?.argv ?? ["open"], path, spot);
  exec(command, rest).catch(() => notify({ title: `Couldn't open ${EDITOR?.name ?? "the file"}`, body: `${command} didn't start`, level: "error" }));
}

export function openWithApp(path) {
  exec("open", [path]).catch(() => {});
}

export function openInFiles({ cwd, on, relative }, line) {
  setShared(FILES_REQUEST, { cwd, on: on ?? null, path: relative, line: lineOf(line), at: Date.now() });
  run("layout.select", FILES_PANEL);
  run("layout.show", { id: "panel" });
}

export function openFile(file, { pane, line, column } = {}) {
  const path = join(file.root, file.relative);
  const kind = kindOfFile(file.relative);
  if (kind === "markdown") openMarkdown(path, { pane, line, on: file.on });
  else if (file.on) openInFiles(file, line);
  else if (kind === "canvas") openCanvas(path);
  else if (kind !== "text") openWithApp(path);
  else if (editorName()) openInEditor(path, { line, column });
  else openInFiles(file, line);
}
