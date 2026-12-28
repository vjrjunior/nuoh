export const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
export const CANVAS_FILE = /\.canvas$/i;

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|heic|tiff?)$/i;
const DOCUMENT = /\.(pdf|docx?|xlsx?|pptx?|key|numbers|pages|zip|tar|gz|tgz|dmg|mp3|mp4|mov|wav)$/i;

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

export function join(root, relative) {
  return relative ? `${root.replace(/\/+$/, "")}/${relative}` : root;
}

export const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function kindOfFile(name) {
  if (MARKDOWN_FILE.test(name)) return "markdown";
  if (CANVAS_FILE.test(name)) return "canvas";
  if (IMAGE.test(name)) return "image";
  if (DOCUMENT.test(name)) return "document";
  return "text";
}
