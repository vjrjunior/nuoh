export const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
export const CANVAS_FILE = /\.canvas$/i;

export const isWinPath = (path) => /^[A-Za-z]:[\\/]/.test(String(path ?? ""));

export function nameOf(path) {
  const text = String(path);
  const parts = text.split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0) return text;
  const last = parts[parts.length - 1];
  return /^[A-Za-z]:$/.test(last) ? text : last;
}

export function folderOf(path) {
  const trimmed = String(path).replace(/[\\/]+$/, "");
  if (/^[A-Za-z]:$/.test(trimmed)) return `${trimmed}\\`;
  const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (cut < 0) return "";
  if (cut === 0) return "/";
  if (/^[A-Za-z]:$/.test(trimmed.slice(0, cut))) return `${trimmed.slice(0, cut)}\\`;
  return trimmed.slice(0, cut);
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
  const match = String(path).match(/^~[\\/](.*)$/);
  if (!match) return path;
  const base = String(home).replace(/[\\/]+$/, "");
  return `${base}${base.includes("\\") ? "\\" : "/"}${match[1]}`;
}

export function shortFolder(path, home) {
  if (!home) return path;
  const base = String(home).replace(/[\\/]+$/, "");
  if (path === home || path === base) return "~";
  if (base && String(path).startsWith(base)) {
    const next = String(path)[base.length];
    if (next === "/" || next === "\\") return `~${String(path).slice(base.length)}`;
  }
  return path;
}
