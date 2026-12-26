export const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
export const CANVAS_FILE = /\.canvas$/i;

const WIN_ROOT = /^(?:[A-Za-z]:(?=[\\/])|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)/;

export const isWinPath = (path) => WIN_ROOT.test(String(path ?? ""));

export const nativePath = (path) => (isWinPath(path) ? String(path).replace(/\//g, "\\") : path);

export function nameOf(path) {
  const text = String(path);
  if (!isWinPath(text)) return text.replace(/\/+$/, "").split("/").pop() || text;
  return text.slice(WIN_ROOT.exec(text)[0].length).split(/[\\/]/).filter(Boolean).pop() ?? text;
}

export function folderOf(path) {
  const text = String(path);
  if (isWinPath(text)) {
    const root = WIN_ROOT.exec(text)[0];
    const trimmed = text.replace(/[\\/]+$/, "");
    const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
    return cut > root.length ? trimmed.slice(0, cut) : `${root}${text[root.length] ?? "\\"}`;
  }
  const trimmed = text.replace(/\/+$/, "");
  const cut = trimmed.lastIndexOf("/");
  return cut > 0 ? trimmed.slice(0, cut) : cut === 0 ? "/" : "";
}

export function normalPath(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return path;
  const parts = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

export function expandHome(path, home) {
  if (path === "~") return home;
  if (isWinPath(home)) return /^~[\\/]/.test(path) ? nativePath(`${home.replace(/[\\/]+$/, "")}/${path.slice(2)}`) : path;
  return path.startsWith("~/") ? `${String(home).replace(/\/+$/, "")}/${path.slice(2)}` : path;
}

export function shortFolder(path, home) {
  if (home && path === home) return "~";
  if (home && (path.startsWith(`${home}/`) || (isWinPath(home) && path.startsWith(`${home}\\`)))) return `~${path.slice(home.length)}`;
  return path;
}
