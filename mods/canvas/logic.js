import { boxAround, overlapping, samples, visibleRect } from "../../lib/canvas/geometry.js";
import { nameOf } from "../../lib/paths.js";

export const CANVAS_FILE = /\.canvas$/i;
export const BOARD_FOLDER = ".nuoh/canvas";
export const TYPES = ["text", "file", "link", "group"];
export const SIDES = ["top", "right", "bottom", "left"];
export const ENDS = ["none", "arrow"];
export const PRESET_COLORS = ["1", "2", "3", "4", "5", "6"];
export const SHAPES = ["rectangle", "circle", "diamond"];
const HEX = /^#[0-9a-fA-F]{6}$/;
const NUMBERS = ["x", "y", "width", "height"];
const CONTENT = { text: "text", file: "file", link: "url", group: "label" };
export const ARROW = 10;
export const VIEW_MARGIN = 160;
export const LIST = { width: 360, row: 48, head: 24, max: 8, foot: 72 };
export const NEW_POPUP = { width: 380, head: 96, row: 32, rows: 6, foot: 56 };

export const isBoardFile = (path) => typeof path === "string" && CANVAS_FILE.test(path);

export const boardName = (file) => nameOf(file).replace(CANVAS_FILE, "");

function isObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function label(node, index) {
  return typeof node?.id === "string" && node.id ? `"${node.id}"` : String(index + 1);
}

export function checkCanvas(value) {
  if (!isObject(value)) return ["the file is not a JSON object"];
  const problems = [];
  if (value.nodes !== undefined && !Array.isArray(value.nodes)) problems.push("nodes is not a list");
  if (value.edges !== undefined && !Array.isArray(value.edges)) problems.push("edges is not a list");
  if (problems.length) return problems;
  const ids = new Set();
  const take = (id, what) => {
    if (ids.has(id)) problems.push(`two ${what} are named "${id}"`);
    ids.add(id);
  };
  const nodes = new Set();
  for (const [index, node] of (value.nodes ?? []).entries()) {
    if (!isObject(node)) {
      problems.push(`node ${index + 1} is not an object`);
      continue;
    }
    const name = label(node, index);
    if (typeof node.id !== "string" || !node.id) problems.push(`node ${name} has no id`);
    else {
      take(node.id, "nodes or edges");
      nodes.add(node.id);
    }
    if (!TYPES.includes(node.type)) problems.push(node.type === undefined ? `node ${name} has no type` : `node ${name} has an unknown type "${node.type}"`);
    for (const key of NUMBERS) if (typeof node[key] !== "number" || !Number.isFinite(node[key])) problems.push(`node ${name} has no ${key}`);
    const content = CONTENT[node.type];
    if (content && node[content] !== undefined && typeof node[content] !== "string") problems.push(`node ${name}'s ${content} is not text`);
    if ((node.type === "file" || node.type === "link") && typeof node[content] !== "string") problems.push(`node ${name} has no ${content}`);
    if (node.color !== undefined && !PRESET_COLORS.includes(node.color) && !HEX.test(node.color)) problems.push(`node ${name} has a color it can't draw: "${node.color}"`);
  }
  for (const [index, edge] of (value.edges ?? []).entries()) {
    if (!isObject(edge)) {
      problems.push(`edge ${index + 1} is not an object`);
      continue;
    }
    const name = label(edge, index);
    if (typeof edge.id !== "string" || !edge.id) problems.push(`edge ${name} has no id`);
    else take(edge.id, "nodes or edges");
    for (const end of ["fromNode", "toNode"]) {
      if (typeof edge[end] !== "string") problems.push(`edge ${name} has no ${end}`);
      else if (!nodes.has(edge[end])) problems.push(`edge ${name} goes ${end === "fromNode" ? "from" : "to"} "${edge[end]}", which is not a node`);
    }
    for (const side of ["fromSide", "toSide"]) if (edge[side] !== undefined && !SIDES.includes(edge[side])) problems.push(`edge ${name} has an unknown ${side} "${edge[side]}"`);
    for (const end of ["fromEnd", "toEnd"]) if (edge[end] !== undefined && !ENDS.includes(edge[end])) problems.push(`edge ${name} has an unknown ${end} "${edge[end]}"`);
    if (edge.color !== undefined && !PRESET_COLORS.includes(edge.color) && !HEX.test(edge.color)) problems.push(`edge ${name} has a color it can't draw: "${edge.color}"`);
    if (edge.label !== undefined && typeof edge.label !== "string") problems.push(`edge ${name}'s label is not text`);
  }
  return problems;
}

export function parseCanvas(text) {
  if (String(text ?? "").trim() === "") return { board: { nodes: [], edges: [] }, problems: [] };
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { board: null, problems: [`not valid JSON: ${error.message}`] };
  }
  const problems = checkCanvas(value);
  if (problems.length) return { board: null, problems };
  return { board: { ...value, nodes: value.nodes ?? [], edges: value.edges ?? [] }, problems };
}

export function serializeCanvas(board) {
  const { nodes = [], edges = [], ...rest } = board;
  return `${JSON.stringify({ nodes, edges, ...rest }, null, 2)}\n`;
}

export const EMPTY_BOARD = serializeCanvas({ nodes: [], edges: [] });

export function boxOf(node) {
  return { x: node.x, y: node.y, w: Math.max(1, node.width), h: Math.max(1, node.height) };
}

export function boxesOf(board, moved = () => null) {
  const out = {};
  for (const node of board.nodes) {
    const box = boxOf(node);
    const at = moved(node.id);
    out[node.id] = at ? { ...box, ...at } : box;
  }
  return out;
}

export function sidePoint(box, side) {
  if (side === "top") return { x: box.x + box.w / 2, y: box.y };
  if (side === "bottom") return { x: box.x + box.w / 2, y: box.y + box.h };
  if (side === "left") return { x: box.x, y: box.y + box.h / 2 };
  return { x: box.x + box.w, y: box.y + box.h / 2 };
}

export const NORMAL = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };

export function facingSides(a, b) {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const from = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";
  return { from, to: OPPOSITE[from] };
}

export function nearestSide(box, point) {
  const distances = SIDES.map((side) => {
    const at = sidePoint(box, side);
    return { side, d: Math.hypot(point.x - at.x, point.y - at.y) };
  });
  return distances.sort((a, b) => a.d - b.d)[0].side;
}

export function edgeRoute(edge, boxes) {
  const a = boxes[edge.fromNode];
  const b = boxes[edge.toNode];
  if (!a || !b) return null;
  const facing = facingSides(a, b);
  const fromSide = SIDES.includes(edge.fromSide) ? edge.fromSide : facing.from;
  const toSide = SIDES.includes(edge.toSide) ? edge.toSide : facing.to;
  return curveBetween(sidePoint(a, fromSide), fromSide, sidePoint(b, toSide), toSide);
}

export function curveBetween(from, fromSide, to, toSide) {
  const bend = Math.max(24, Math.min(160, Math.hypot(to.x - from.x, to.y - from.y) / 2));
  const c1 = { x: from.x + NORMAL[fromSide].x * bend, y: from.y + NORMAL[fromSide].y * bend };
  const c2 = toSide ? { x: to.x + NORMAL[toSide].x * bend, y: to.y + NORMAL[toSide].y * bend } : to;
  return { fromSide, toSide, from, to, segments: [{ from, c1, c2, to }] };
}

export function arrowHead(point, side, size = ARROW) {
  const n = NORMAL[side];
  const base = { x: point.x + n.x * size, y: point.y + n.y * size };
  const across = { x: -n.y * size * 0.5, y: n.x * size * 0.5 };
  return [
    [point.x, point.y],
    [base.x + across.x, base.y + across.y],
    [base.x - across.x, base.y - across.y],
  ];
}

export function labelSpot(route) {
  const points = samples(route.segments, 16);
  return points[Math.floor(points.length / 2)];
}

export function sceneOf(board, { viewport, camera, moved = () => null }) {
  const boxes = boxesOf(board, moved);
  const places = {};
  for (const [id, box] of Object.entries(boxes)) places[id] = { x: box.x, y: box.y };
  const view = visibleRect(viewport, camera, VIEW_MARGIN / camera.z);
  const shown = new Set(board.nodes.filter((node) => overlapping(boxes[node.id], view)).map((node) => node.id));
  const routes = [];
  for (const edge of board.edges) {
    const route = edgeRoute(edge, boxes);
    if (route) routes.push({ ...route, edge, shown: shown.has(edge.fromNode) || shown.has(edge.toNode) || overlapping(boxAround([boxes[edge.fromNode], boxes[edge.toNode]]), view) });
  }
  return { boxes, places, box: boxAround(Object.values(boxes)), routes, shown };
}

export function insideBox(outer, inner) {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function groupMembers(board, id, boxes = boxesOf(board)) {
  const group = boxes[id];
  if (!group) return [];
  return board.nodes.filter((node) => node.id !== id && insideBox(group, boxes[node.id])).map((node) => node.id);
}

export function nodeAt(board, point, boxes = boxesOf(board)) {
  const contains = (box) => point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
  const hits = board.nodes.filter((node) => contains(boxes[node.id]));
  const top = [...hits].reverse();
  return (top.find((node) => node.type !== "group") ?? top[0])?.id ?? null;
}

export function shapeOf(node) {
  const shape = node?.styleAttributes?.shape;
  return shape === "circle" || shape === "diamond" ? shape : "rectangle";
}

export function isBareText(node) {
  return node?.type === "text" && node.styleAttributes?.border === "invisible";
}

export function isShape(node) {
  return node?.type === "text" && !isBareText(node) && (shapeOf(node) !== "rectangle" || node.styleAttributes?.textAlign === "center");
}

export function ellipsePoints(box, steps = 48) {
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    points.push([box.x + box.w / 2 + (Math.cos(a) * box.w) / 2, box.y + box.h / 2 + (Math.sin(a) * box.h) / 2]);
  }
  return points;
}

export function diamondPoints(box) {
  return [
    [box.x + box.w / 2, box.y],
    [box.x + box.w, box.y + box.h / 2],
    [box.x + box.w / 2, box.y + box.h],
    [box.x, box.y + box.h / 2],
  ];
}

export function linkParts(url) {
  const text = String(url ?? "");
  const match = /^([a-z][a-z0-9+.-]*:)\/\/([^/?#]*)([^?#]*)/i.exec(text);
  if (!match) return { host: text, rest: "" };
  return { host: match[2], rest: match[3] === "/" ? "" : match[3] };
}

export function relativeTo(root, path) {
  if (!root || !path) return path ?? "";
  const base = root.endsWith("/") ? root : `${root}/`;
  return path.startsWith(base) ? path.slice(base.length) : path;
}

export function parseFileList(output) {
  return String(output ?? "")
    .split("\0")
    .filter((one) => one && CANVAS_FILE.test(one));
}

export function boardsOf(repos) {
  const out = [];
  const seen = new Set();
  for (const repo of repos) {
    for (const relative of [...new Set(repo.files)].sort((a, b) => a.localeCompare(b))) {
      const file = `${repo.root}/${relative}`;
      if (seen.has(file)) continue;
      seen.add(file);
      out.push({ file, root: repo.root, main: repo.main, group: repo.label, relative, name: boardName(file) });
    }
  }
  return out;
}

export function repoLabel(root, main) {
  return root === main ? `${nameOf(main)} · repository` : `${nameOf(main)} · ${nameOf(root)}`;
}

export function withRecent(boards, recent) {
  const known = new Set(boards.map((board) => board.file));
  const extra = (recent ?? [])
    .filter((file) => isBoardFile(file) && !known.has(file))
    .map((file) => ({ file, root: null, main: null, group: null, relative: nameOf(file), name: boardName(file), recent: true }));
  return [...boards, ...extra];
}

export function listGroups(boards) {
  const groups = [];
  for (const board of boards) {
    const key = board.recent ? "recent" : board.root;
    let group = groups.find((one) => one.key === key);
    if (!group) {
      group = { key, label: board.recent ? "recent" : board.group, icon: board.recent ? "clock" : "git-branch", items: [] };
      groups.push(group);
    }
    group.items.push(board);
  }
  const recent = groups.findIndex((group) => group.key === "recent");
  if (recent >= 0) groups.push(...groups.splice(recent, 1));
  return groups;
}

export function listHeight(count, heads) {
  return Math.min(Math.max(count, 1) * LIST.row + heads * LIST.head, LIST.max * LIST.row) + LIST.foot;
}

export function newPopupHeight(repos) {
  return NEW_POPUP.head + Math.min(Math.max(repos, 1), NEW_POPUP.rows) * NEW_POPUP.row + NEW_POPUP.foot;
}

export function reposFirst(repos, first) {
  const at = repos.findIndex((repo) => repo.root === first);
  return at <= 0 ? repos : [repos[at], ...repos.slice(0, at), ...repos.slice(at + 1)];
}

export function slug(name) {
  const text = String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_ -]+/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return text || "canvas";
}

export function newBoardFile(root, name, taken) {
  const base = `${root}/${BOARD_FOLDER}/${slug(name)}`;
  let file = `${base}.canvas`;
  for (let n = 2; taken.has(file); n += 1) file = `${base}-${n}.canvas`;
  return file;
}
