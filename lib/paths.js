export const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
export const CANVAS_FILE = /\.canvas$/i;

export function nameOf(path) {
  return String(path).replace(/\/+$/, "").split("/").pop() || String(path);
}

export function folderOf(path) {
  const trimmed = String(path).replace(/\/+$/, "");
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
  return path.startsWith("~/") ? `${String(home).replace(/\/+$/, "")}/${path.slice(2)}` : path;
}

export function shortFolder(path, home) {
  if (home && path === home) return "~";
  if (home && path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`;
  return path;
}
