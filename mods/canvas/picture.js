import { boxAround } from "../../lib/canvas/geometry.js";
import { folderOf, nameOf } from "../../lib/paths.js";
import { ARROW, arrowHead, boardName, boxesOf, diamondPoints, edgeRoute, isBareText, labelSpot, linkParts, MIN_SIZE, shapeOf } from "./logic.js";

export const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;
export const IMAGE_MAX = { w: 640, h: 480 };
export const PASTED_SIZE = { w: 320, h: 200 };
export const EXPORT_MARGIN = 40;
export const PNG_SCALE = 2;
export const PNG_SIDE = 8000;
export const EXPORT_POPUP = { width: 320, height: 156 };
export const KINDS = ["svg", "png"];

const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const CHAR = 0.56;
const PAD = 12;
const LABEL_CHAR = 6.4;
const LABEL_TEXT = 11.5;
const BODY = { size: 13, line: 19 };
const HEADINGS = [
  { size: 20, line: 26 },
  { size: 17, line: 23 },
  { size: 15, line: 21 },
];

export const isImageFile = (path) => typeof path === "string" && IMAGE_FILE.test(path);

function extension(path) {
  const match = /\.([a-z0-9]+)$/i.exec(String(path ?? ""));
  return match ? match[1].toLowerCase() : "";
}

export function imageMime(path) {
  return MIME[extension(path)] ?? null;
}

export function absoluteFile(root, file) {
  if (!file || file.startsWith("/")) return file;
  return `${root}/${file}`;
}

export function exportTarget(file, kind) {
  return `${folderOf(file)}/${boardName(file)}.${kind}`;
}

export function parseShasum(output) {
  const match = /^([0-9a-f]{64})\b/i.exec(String(output ?? "").trim());
  return match ? match[1].toLowerCase() : null;
}

export function pictureName(hash, path) {
  return `${hash.slice(0, 16)}.${extension(path) || "png"}`;
}

export function imageSize(output) {
  const read = (key) => {
    const match = new RegExp(`${key}:\\s*([0-9.]+)`).exec(String(output ?? ""));
    return match ? Number(match[1]) : null;
  };
  const width = read("pixelWidth");
  const height = read("pixelHeight");
  if (!width || !height) return null;
  const density = (dpi) => (dpi && dpi > 72 ? dpi / 72 : 1);
  return { w: width / density(read("dpiWidth")), h: height / density(read("dpiHeight")) };
}

export function pastedBox(size, at, max = IMAGE_MAX) {
  const own = size && size.w > 0 && size.h > 0 ? size : PASTED_SIZE;
  const scale = Math.min(1, max.w / own.w, max.h / own.h);
  const w = Math.max(MIN_SIZE.w, Math.round(own.w * scale));
  const h = Math.max(MIN_SIZE.h, Math.round(own.h * scale));
  return { x: at.x - w / 2, y: at.y - h / 2, w, h };
}

export function exportBox(board, margin = EXPORT_MARGIN) {
  const all = boxAround(Object.values(boxesOf(board)));
  if (!all) return null;
  return { x: all.x - margin, y: all.y - margin, w: all.w + 2 * margin, h: all.h + 2 * margin };
}

export function pngScale(board, side = PNG_SIDE) {
  const box = exportBox(board);
  if (!box) return PNG_SCALE;
  return Math.min(PNG_SCALE, side / Math.max(box.w, box.h));
}

const num = (value) => String(Math.round(value * 100) / 100);

function escape(text) {
  return String(text ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
}

function paint(attr, color) {
  if (!color) return `${attr}="none"`;
  const match = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(color);
  if (!match) return `${attr}="${escape(color)}"`;
  const alpha = match[2] ? parseInt(match[2], 16) / 255 : 1;
  return alpha < 1 ? `${attr}="#${match[1]}" ${attr}-opacity="${Math.round(alpha * 1000) / 1000}"` : `${attr}="#${match[1]}"`;
}

function fontList(font) {
  return [font, "-apple-system", "Helvetica", "sans-serif"]
    .filter(Boolean)
    .map((one) => (/\s/.test(one) ? `'${one}'` : one))
    .join(", ");
}

function inline(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/\*(\S(?:.*?\S)?)\*/g, "$1")
    .replace(/~~(.+?)~~/g, "$1");
}

export function markdownLines(markdown) {
  const out = [];
  let fenced = false;
  for (const raw of String(markdown ?? "").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      out.push({ text: raw, ...BODY, weight: 400 });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (heading) {
      out.push({ text: inline(heading[2].trim()), ...(HEADINGS[heading[1].length - 1] ?? BODY), weight: 600 });
      continue;
    }
    const item = /^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(raw);
    if (item) {
      out.push({ text: `${item[1]}• ${inline(item[2])}`, ...BODY, weight: 400 });
      continue;
    }
    out.push({ text: inline(raw.replace(/^\s*>\s?/, "")), ...BODY, weight: 400 });
  }
  while (out.length && !out.at(-1).text.trim()) out.pop();
  return out;
}

export function wrapText(text, width, size) {
  const most = Math.max(1, Math.floor(width / (size * CHAR)));
  if (text.length <= most) return [text];
  const lines = [];
  let line = "";
  for (const word of text.split(/(\s+)/)) {
    if (!word) continue;
    if ((line + word).length <= most) {
      line += word;
      continue;
    }
    if (line.trim()) lines.push(line.trimEnd());
    line = /^\s+$/.test(word) ? "" : word;
    while (line.length > most) {
      lines.push(line.slice(0, most));
      line = line.slice(most);
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines.length ? lines : [""];
}

function cut(text, width, size) {
  const most = Math.max(1, Math.floor(width / (size * CHAR)));
  return text.length <= most ? text : `${text.slice(0, Math.max(1, most - 1))}…`;
}

function textLines(node, box, center) {
  const lines = [];
  for (const line of markdownLines(node.text)) for (const part of wrapText(line.text, box.w, line.size)) lines.push({ ...line, text: part });
  const fitting = [];
  let height = 0;
  for (const line of lines) {
    if (height + line.line > box.h + 0.5) break;
    fitting.push(line);
    height += line.line;
  }
  let y = center ? box.y + (box.h - height) / 2 : box.y;
  const x = center ? box.x + box.w / 2 : box.x;
  return fitting.map((line) => {
    const baseline = y + line.line / 2 + line.size * 0.35;
    y += line.line;
    return { ...line, x, y: baseline };
  });
}

function textEl(x, y, text, { size, weight = 400, color, anchor = null }) {
  if (!text) return "";
  const weightAttr = weight !== 400 ? ` font-weight="${weight}"` : "";
  const anchorAttr = anchor ? ` text-anchor="${anchor}"` : "";
  return `<text x="${num(x)}" y="${num(y)}" font-size="${num(size)}"${weightAttr}${anchorAttr} ${paint("fill", color)} xml:space="preserve">${escape(text)}</text>`;
}

function rectEl(box, { radius = 0, fill = null, stroke = null, width = 1 }) {
  const corner = radius ? ` rx="${num(radius)}"` : "";
  const line = stroke ? ` ${paint("stroke", stroke)} stroke-width="${num(width)}"` : "";
  return `<rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.w)}" height="${num(box.h)}"${corner} ${paint("fill", fill)}${line}/>`;
}

function inset(box, by) {
  return { x: box.x + by, y: box.y + by, w: Math.max(0, box.w - 2 * by), h: Math.max(0, box.h - 2 * by) };
}

function tileLines(box, title, detail, t) {
  const width = box.w - 2 * PAD;
  const middle = box.y + box.h / 2;
  if (!detail) return [textEl(box.x + PAD, middle + 4.5, cut(title, width, 13), { size: 13, weight: 500, color: t.foreground })];
  return [textEl(box.x + PAD, middle - 2, cut(title, width, 13), { size: 13, weight: 500, color: t.foreground }), textEl(box.x + PAD, middle + 14, cut(detail, width, 11), { size: 11, color: t.muted })];
}

export function boardSvg(board, { colors: t, look = () => null, font = "Geist", images = {}, scale = 1, edgeWidth = 1.5, margin = EXPORT_MARGIN }) {
  const view = exportBox(board, margin);
  if (!view) return null;
  const boxes = boxesOf(board);
  const defs = [];
  let clips = 0;
  const clip = (box, radius) => {
    clips += 1;
    defs.push(`<clipPath id="c${clips}">${rectEl(box, { radius })}</clipPath>`);
    return `c${clips}`;
  };
  const card = (box, color, radius = 8) => {
    const tint = look(color);
    return rectEl(box, { radius, fill: tint ? tint.fill : t.surface, stroke: tint ? tint.line : `${t.foreground}1F` });
  };
  const groups = [];
  const nodes = [];
  for (const node of board.nodes) {
    const box = boxes[node.id];
    if (node.type === "group") {
      const tint = look(node.color)?.color ?? null;
      groups.push(rectEl(box, { radius: 14, fill: tint ? `${tint}14` : `${t.foreground}0A`, stroke: tint ? `${tint}66` : `${t.foreground}1A` }));
      if (node.label) groups.push(textEl(box.x + 14, box.y + 22, cut(node.label, box.w - 28, LABEL_TEXT), { size: LABEL_TEXT, weight: 500, color: t.muted }));
      continue;
    }
    if (node.type === "file") {
      const picture = images[node.id];
      nodes.push(card(box, node.color));
      if (picture) {
        const inner = inset(box, 1);
        nodes.push(`<image x="${num(inner.x)}" y="${num(inner.y)}" width="${num(inner.w)}" height="${num(inner.h)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clip(inner, 7)})" href="${picture}"/>`);
      } else nodes.push(...tileLines(box, nameOf(node.file), folderOf(node.file), t));
      continue;
    }
    if (node.type === "link") {
      const parts = linkParts(node.url);
      nodes.push(card(box, node.color), ...tileLines(box, parts.host, parts.rest, t));
      continue;
    }
    const shape = shapeOf(node);
    const bare = isBareText(node);
    const tint = look(node.color);
    if (shape === "circle") nodes.push(`<ellipse cx="${num(box.x + box.w / 2)}" cy="${num(box.y + box.h / 2)}" rx="${num(box.w / 2)}" ry="${num(box.h / 2)}" ${paint("fill", tint ? tint.fill : t.surface)} ${paint("stroke", tint ? tint.line : `${t.foreground}33`)} stroke-width="1"/>`);
    else if (shape === "diamond") nodes.push(`<polygon points="${diamondPoints(box).map(([x, y]) => `${num(x)},${num(y)}`).join(" ")}" ${paint("fill", tint ? tint.fill : t.surface)} ${paint("stroke", tint ? tint.line : `${t.foreground}33`)} stroke-width="1"/>`);
    else if (!bare) nodes.push(card(box, node.color));
    const shrink = shape === "diamond" ? 0.2 : shape === "circle" ? 0.12 : 0;
    const shaped = { x: box.x + box.w * shrink, y: box.y + box.h * shrink, w: box.w * (1 - 2 * shrink), h: box.h * (1 - 2 * shrink) };
    const inner = inset(shaped, PAD);
    const center = shape !== "rectangle" || node.styleAttributes?.textAlign === "center";
    const lines = textLines(node, inner, center);
    if (!lines.length) continue;
    const id = clip(shaped, bare ? 0 : 8);
    nodes.push(`<g clip-path="url(#${id})">${lines.map((line) => textEl(line.x, line.y, line.text, { size: line.size, weight: line.weight, color: t.foreground, anchor: center ? "middle" : null })).join("")}</g>`);
  }
  const edges = [];
  const labels = [];
  for (const edge of board.edges) {
    const route = edgeRoute(edge, boxes);
    if (!route) continue;
    const color = look(edge.color)?.color ?? t.muted;
    const d = route.segments.map((seg, index) => `${index ? "" : `M${num(seg.from.x)} ${num(seg.from.y)} `}C${num(seg.c1.x)} ${num(seg.c1.y)} ${num(seg.c2.x)} ${num(seg.c2.y)} ${num(seg.to.x)} ${num(seg.to.y)}`).join(" ");
    edges.push(`<path d="${d}" fill="none" ${paint("stroke", color)} stroke-width="${num(edgeWidth)}" stroke-linecap="round"/>`);
    const ends = [(edge.toEnd ?? "arrow") === "arrow" ? [route.to, route.toSide] : null, edge.fromEnd === "arrow" ? [route.from, route.fromSide] : null].filter(Boolean);
    for (const [point, side] of ends) edges.push(`<polygon points="${arrowHead(point, side, ARROW).map(([x, y]) => `${num(x)},${num(y)}`).join(" ")}" ${paint("fill", color)}/>`);
    if (!edge.label) continue;
    const at = labelSpot(route);
    const width = edge.label.length * LABEL_CHAR + 14;
    const height = LABEL_TEXT + 10;
    labels.push(rectEl({ x: at.x - width / 2, y: at.y - height / 2, w: width, h: height }, { radius: 5, fill: t.surface, stroke: `${t.foreground}1F` }));
    labels.push(textEl(at.x, at.y + LABEL_TEXT * 0.35, edge.label, { size: LABEL_TEXT, color: t.muted, anchor: "middle" }));
  }
  const body = [rectEl(view, { fill: t.surface }), ...groups, ...edges, ...nodes, ...labels].filter(Boolean);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${num(view.w * scale)}" height="${num(view.h * scale)}" viewBox="${num(view.x)} ${num(view.y)} ${num(view.w)} ${num(view.h)}" font-family="${escape(fontList(font))}">`;
  return `${[head, ...(defs.length ? [`<defs>${defs.join("")}</defs>`] : []), ...body, "</svg>"].join("\n")}\n`;
}
