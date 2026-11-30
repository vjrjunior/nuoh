import { EDGE, NODE_IMAGE_H, NODE_WIDTH } from "../../kit/kit.js";
import { graphOf, nodeKind, reach, ancestors } from "../../lib/workflow.js";

export const LABEL = 22;
export const PORT_Y = 24;
export const GRID = 24;
export const ZOOM = { min: 0.25, max: 2, step: 1.2 };
export const FIT_MARGIN = 64;
export const TIDY = { column: 96, row: 48, part: 96 };
export const LOOP = { drop: 56, side: 48 };
export const EDGE_HIT = 14;
export const MAP = { width: 200, height: 128, pad: 8 };
export const RESULT_H = 74;
export const HISTORY_H = 22;
export const FILE_RESULT_H = 41;
export const IMAGE_RESULT_H = FILE_RESULT_H + 4 + NODE_IMAGE_H;
export const GIVES_H = 32;
export const COMET_MS = 90;
export const PORT_REACH = 18;
const FIELD_1 = 34;
const FIELD_2 = 52;
const FIELD_3 = 70;

export function clampZoom(z) {
  return Math.min(ZOOM.max, Math.max(ZOOM.min, z));
}

export function toScreen(point, camera) {
  return { x: point.x * camera.z + camera.x, y: point.y * camera.z + camera.y };
}

export function toWorld(point, camera) {
  return { x: (point.x - camera.x) / camera.z, y: (point.y - camera.y) / camera.z };
}

export function zoomAt(camera, z, point) {
  const next = clampZoom(z);
  const world = toWorld(point, camera);
  return { z: next, x: point.x - world.x * next, y: point.y - world.y * next };
}

export function centerCamera(place, height, viewport, camera) {
  const z = Math.max(camera.z, 0.75);
  return { z, x: viewport.width / 2 - (place.x + NODE_WIDTH / 2) * z, y: viewport.height / 2 - (place.y + height / 2) * z };
}

export function menuAnchor(place, camera) {
  if (!place) return { x: 16, y: 16 };
  const at = toScreen(place, camera);
  return { x: at.x + (NODE_WIDTH * camera.z) / 2 - 130, y: at.y - 8 - 40 };
}

export function menuSpot(at, viewport, width, height) {
  return { x: Math.max(8, Math.min(at.x, viewport.width - width - 8)), y: Math.max(8, Math.min(at.y, viewport.height - height - 8)) };
}

export function nodeHeight(node, { history = false, ...options } = {}) {
  return baseHeight(node, options) + (history ? HISTORY_H : 0);
}

function baseHeight(node, { result = false, image = false, file = false, fields = 0, waiting = false, inputs = 0, worktree = false } = {}) {
  const kind = nodeKind(node);
  const card = (inner) => LABEL + 20 + inner;
  const extra = result ? 8 + (image ? IMAGE_RESULT_H : file ? FILE_RESULT_H : fields ? 23 + fields * 17 : RESULT_H) : 0;
  if (kind === "start") return card(inputs * (FIELD_1 + 8) + 22 + 8 + (worktree ? FIELD_1 + 8 : 0) + 28);
  if (kind === "agent" || kind === "continue") return card(FIELD_3 + 8 + 24 + GIVES_H + 8 + 28) + extra;
  if (kind === "run") return card(FIELD_1 + 8 + 22 + GIVES_H + 8 + 28) + extra;
  if (kind === "condition") return card(FIELD_1 + 8 + 22 + 8 + 22);
  if (kind === "approve") return card(18 + (node.show ? 8 + 34 : 0) + (waiting ? 8 + 28 : 0)) + extra;
  if (kind === "notify" || kind === "write") return card(FIELD_1 + 8 + FIELD_2 + 8 + 24 + 8 + 28) + extra;
  const rows = Array(inputs).fill(FIELD_1);
  const stack = (parts) => card(parts.reduce((sum, part) => sum + part, 0) + 8 * (parts.length - 1));
  if (kind === "schedule") return stack(node.schedule?.every !== undefined ? [24, FIELD_1, 16, 24, ...rows, 28] : [24, FIELD_1, 24, 16, 24, ...rows, 28]);
  if (kind === "webhook") return stack([14, FIELD_1, 28, 16, 24, ...rows, 28]);
  if (kind === "event") return stack([14, 24, FIELD_1, FIELD_1, 24, ...rows, 28]);
  if (kind === "file") return stack([14, FIELD_1, FIELD_1, 16, 24, ...rows, 28]);
  if (kind === "comment") return card(FIELD_1 + 8 + FIELD_2 + 8 + 28) + extra;
  return card(28);
}

export function inPort(node, place) {
  return { x: place.x, y: place.y + LABEL + PORT_Y };
}

export function pullTarget(nodes, places, heights, world, z) {
  let target = null;
  for (const node of nodes) {
    const place = places[node.id];
    const port = inPort(node, place);
    const inside = world.x >= place.x && world.x <= place.x + NODE_WIDTH && world.y >= place.y && world.y <= place.y + (heights[node.id] ?? 0);
    if (inside || Math.hypot(world.x - port.x, world.y - port.y) * z <= PORT_REACH) target = node.id;
  }
  return target;
}

export function outPort(node, place, branch) {
  if (nodeKind(node) === "condition") {
    const row = LABEL + 10 + FIELD_1 + 8 + 11;
    return { x: place.x + NODE_WIDTH, y: place.y + (branch === "no" ? row + 30 : row) };
  }
  return { x: place.x + NODE_WIDTH, y: place.y + LABEL + PORT_Y };
}

export function curve(from, to) {
  const bend = Math.max(EDGE.bend, Math.abs(to.x - from.x) / 2);
  return { from, c1: { x: from.x + bend, y: from.y }, c2: { x: to.x - bend, y: to.y }, to };
}

export function loopRoute(from, to, floor) {
  const y = floor + LOOP.drop;
  return [
    { from, c1: { x: from.x + LOOP.side, y: from.y }, c2: { x: from.x + LOOP.side, y }, to: { x: from.x, y } },
    { line: true, from: { x: from.x, y }, to: { x: to.x, y } },
    { from: { x: to.x, y }, c1: { x: to.x - LOOP.side, y }, c2: { x: to.x - LOOP.side, y: to.y }, to },
  ];
}

function bezierAt(seg, t) {
  const u = 1 - t;
  const p = (a, b, c, d) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return { x: p(seg.from.x, seg.c1.x, seg.c2.x, seg.to.x), y: p(seg.from.y, seg.c1.y, seg.c2.y, seg.to.y) };
}

export function screenSegments(segments, camera) {
  return segments.map((seg) => ({
    line: seg.line,
    from: toScreen(seg.from, camera),
    to: toScreen(seg.to, camera),
    c1: seg.c1 ? toScreen(seg.c1, camera) : null,
    c2: seg.c2 ? toScreen(seg.c2, camera) : null,
  }));
}

export function samples(segments, steps = 24) {
  const points = [];
  for (const seg of segments) {
    if (seg.line) points.push(seg.from, seg.to);
    else for (let i = 0; i <= steps; i += 1) points.push(bezierAt(seg, i / steps));
  }
  return points;
}

function segmentDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceTo(segments, point) {
  const points = samples(segments);
  let best = Infinity;
  for (let i = 1; i < points.length; i += 1) best = Math.min(best, segmentDistance(point, points[i - 1], points[i]));
  return best;
}

export function midpoint(segments) {
  const points = samples(segments);
  return points[Math.floor(points.length / 2)];
}

export function placeOf(node, places) {
  return places[node.id] ?? { x: 0, y: 0 };
}

export function edgeRoutes(workflow, places, heights) {
  const graph = graphOf(workflow);
  return graph.edges.map((edge) => {
    const from = graph.byId.get(edge.from);
    const to = graph.byId.get(edge.to);
    const start = outPort(from, placeOf(from, places), edge.branch);
    const end = inPort(to, placeOf(to, places));
    if (!graph.loops.has(edge.index)) return { edge, loop: false, segments: [curve(start, end)] };
    const body = new Set([...reach(graph, edge.to)].filter((id) => id === edge.from || ancestors(graph, edge.from).has(id)));
    body.add(edge.to);
    body.add(edge.from);
    const floor = Math.max(...[...body].map((id) => placeOf(graph.byId.get(id), places).y + (heights[id] ?? 0)));
    const segments = loopRoute(start, end, floor);
    return { edge, loop: true, segments, badge: { x: (start.x + end.x) / 2, y: floor + LOOP.drop } };
  });
}

export function hitEdge(routes, point, z) {
  let best = null;
  for (const route of routes) {
    const distance = distanceTo(route.segments, point) * z;
    if (distance <= EDGE_HIT && (!best || distance < best.distance)) best = { index: route.edge.index, distance };
  }
  return best?.index ?? null;
}

export function bounds(nodes, places, heights) {
  if (!nodes.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const place = placeOf(node, places);
    minX = Math.min(minX, place.x);
    minY = Math.min(minY, place.y);
    maxX = Math.max(maxX, place.x + NODE_WIDTH);
    maxY = Math.max(maxY, place.y + (heights[node.id] ?? 0));
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export const GROUP = { pad: 24, title: 28 };
export const GUIDE_PX = 6;

export function boxesOf(nodes, places, heights) {
  const out = {};
  for (const node of nodes) {
    const place = placeOf(node, places);
    out[node.id] = { x: place.x, y: place.y, w: NODE_WIDTH, h: heights[node.id] ?? 0 };
  }
  return out;
}

export const TEXT_LINE = 22;

export function noteBox(note) {
  if (note.kind === "ink") {
    const xs = note.points.map(([x]) => x);
    const ys = note.points.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (note.kind === "text") {
    const lines = String(note.text ?? "").split("\n");
    return { x: note.at[0], y: note.at[1], w: Math.max(40, ...lines.map((line) => line.length * 9)), h: lines.length * TEXT_LINE };
  }
  return { x: note.at[0], y: note.at[1], w: note.size?.[0] ?? 160, h: note.size?.[1] ?? 104 };
}

export function noteBoxes(notes, offset = () => null) {
  const out = {};
  for (const note of notes ?? []) {
    const box = noteBox(note);
    const delta = offset(note.id);
    out[note.id] = delta ? { ...box, x: box.x + delta.x, y: box.y + delta.y } : box;
  }
  return out;
}

function boxAround(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

export function simplify(points, tolerance = 1.5) {
  if (points.length < 3) return points;
  const [first, last] = [points[0], points.at(-1)];
  const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i];
    const d = length === 0 ? Math.hypot(px - first[0], py - first[1]) : Math.abs((last[0] - first[0]) * (first[1] - py) - (first[0] - px) * (last[1] - first[1])) / length;
    if (d > far) {
      far = d;
      index = i;
    }
  }
  if (far <= tolerance) return [first, last];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

export function groupBoxes(groups, places, heights, notes = {}) {
  return (groups ?? []).flatMap((group) => {
    const box = boxAround(group.nodes.flatMap((id) => (places[id] ? [{ x: places[id].x, y: places[id].y, w: NODE_WIDTH, h: heights[id] ?? 0 }] : notes[id] ? [notes[id]] : [])));
    if (!box) return [];
    return [{ id: group.id, title: group.title ?? group.id, nodes: group.nodes, x: box.x - GROUP.pad, y: box.y - GROUP.pad - GROUP.title, w: box.w + 2 * GROUP.pad, h: box.h + 2 * GROUP.pad + GROUP.title }];
  });
}

export function selectionBox(sel, scene) {
  const notes = noteBoxes(scene.workflow.notes);
  return boxAround([...sel.nodes.filter((id) => scene.places[id]).map((id) => ({ ...scene.places[id], w: NODE_WIDTH, h: scene.heights[id] ?? 0 })), ...sel.notes.filter((id) => notes[id]).map((id) => notes[id])]);
}

export function rectOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function touching(rect, boxes) {
  return Object.entries(boxes)
    .filter(([, box]) => box.x < rect.x + rect.w && box.x + box.w > rect.x && box.y < rect.y + rect.h && box.y + box.h > rect.y)
    .map(([id]) => id);
}

function nearest(lines, targets, reach) {
  let pick = null;
  for (const at of lines)
    for (const target of targets) {
      const d = target - at;
      if (Math.abs(d) <= reach && (!pick || Math.abs(d) < Math.abs(pick.d))) pick = { d, at: target };
    }
  return pick;
}

export function guides(moving, others, z) {
  const reach = GUIDE_PX / z;
  const xs = (box) => [box.x, box.x + box.w / 2, box.x + box.w];
  const ys = (box) => [box.y, box.y + box.h / 2, box.y + box.h];
  const gx = nearest(xs(moving), others.flatMap(xs), reach);
  const gy = nearest(ys(moving), others.flatMap(ys), reach);
  const moved = { ...moving, x: moving.x + (gx?.d ?? 0), y: moving.y + (gy?.d ?? 0) };
  const lines = [];
  if (gx) {
    const on = [moved, ...others.filter((box) => xs(box).some((at) => Math.abs(at - gx.at) < 0.5))];
    lines.push({ axis: "x", at: gx.at, from: Math.min(...on.map((box) => box.y)), to: Math.max(...on.map((box) => box.y + box.h)) });
  }
  if (gy) {
    const on = [moved, ...others.filter((box) => ys(box).some((at) => Math.abs(at - gy.at) < 0.5))];
    lines.push({ axis: "y", at: gy.at, from: Math.min(...on.map((box) => box.x)), to: Math.max(...on.map((box) => box.x + box.w)) });
  }
  return { dx: gx?.d ?? 0, dy: gy?.d ?? 0, lines };
}

export function ease(progress) {
  const p = Math.max(0, Math.min(1, progress));
  return 1 - (1 - p) ** 3;
}

export function lerpCamera(from, to, p) {
  return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, z: from.z + (to.z - from.z) * p };
}

export function lerpPlaces(from, to, p) {
  const out = {};
  for (const [id, place] of Object.entries(to)) {
    const start = from[id];
    out[id] = start ? { x: start.x + (place.x - start.x) * p, y: start.y + (place.y - start.y) * p } : place;
  }
  return out;
}

export function cometAt(points, now, stepMs) {
  if (points.length < 2) return null;
  const tick = Math.floor(now / stepMs);
  const index = tick % points.length;
  return { index, lap: Math.floor(tick / points.length) % 2, trail: [1, 2].map((back) => points[(index - back * 2 + points.length * 2) % points.length]), point: points[index] };
}

export function fit(box, viewport) {
  if (!box || !viewport.width || !viewport.height) return { x: FIT_MARGIN, y: FIT_MARGIN, z: 1 };
  const z = clampZoom(Math.min(1, (viewport.width - 2 * FIT_MARGIN) / Math.max(box.w, 1), (viewport.height - 2 * FIT_MARGIN) / Math.max(box.h, 1)));
  return { z, x: (viewport.width - box.w * z) / 2 - box.x * z, y: (viewport.height - box.h * z) / 2 - box.y * z };
}

export function tidy(workflow, heights) {
  const graph = graphOf(workflow);
  const column = new Map();
  for (const id of graph.order) {
    const before = (graph.forwardIn.get(id) ?? []).map((edge) => column.get(edge.from) ?? 0);
    column.set(id, before.length ? Math.max(...before) + 1 : 0);
  }
  const columns = [];
  for (const id of graph.order) (columns[column.get(id)] ??= []).push(id);
  const rank = new Map();
  const renumber = () => columns.forEach((ids) => ids.forEach((id, index) => rank.set(id, index)));
  renumber();
  const mean = (ids) => (ids.length ? ids.reduce((sum, id) => sum + rank.get(id), 0) / ids.length : null);
  for (let sweep = 0; sweep < 4; sweep += 1) {
    const forward = sweep % 2 === 0;
    for (const ids of forward ? columns.slice(1) : columns.slice(0, -1).reverse()) {
      const key = (id) => mean(forward ? (graph.forwardIn.get(id) ?? []).map((edge) => edge.from) : (graph.forwardOut.get(id) ?? []).map((edge) => edge.to)) ?? rank.get(id);
      ids.sort((a, b) => key(a) - key(b) || rank.get(a) - rank.get(b));
      renumber();
    }
  }
  const tall = (ids) => ids.reduce((sum, id) => sum + (heights[id] ?? 0), 0) + TIDY.row * Math.max(0, ids.length - 1);
  const highest = Math.max(0, ...columns.map(tall));
  const places = {};
  columns.forEach((ids, index) => {
    let y = (highest - tall(ids)) / 2;
    for (const id of ids) {
      places[id] = { x: index * (NODE_WIDTH + TIDY.column), y: Math.round(y) };
      y += (heights[id] ?? 0) + TIDY.row;
    }
  });
  return places;
}

export function placesOf(workflow, heights) {
  const nodes = workflow?.nodes ?? [];
  const missing = nodes.some((node) => !Array.isArray(node.at));
  const auto = missing ? tidy(workflow, heights) : {};
  const places = {};
  for (const node of nodes) places[node.id] = Array.isArray(node.at) ? { x: node.at[0], y: node.at[1] } : auto[node.id] ?? { x: 0, y: 0 };
  return places;
}

export function gridLines(viewport, camera) {
  let spacing = GRID * camera.z;
  while (spacing < 20) spacing *= 2;
  const startX = ((camera.x % spacing) + spacing) % spacing;
  const startY = ((camera.y % spacing) + spacing) % spacing;
  const rows = [];
  for (let y = startY; y < viewport.height; y += spacing) rows.push(y);
  return { spacing, startX, rows };
}

function overlaps(a, b, margin) {
  return a.x < b.x + b.w + margin && b.x < a.x + a.w + margin && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;
}

export function freeSpot(nodes, places, heights, center, height = 200) {
  const boxes = nodes.map((node) => ({ ...placeOf(node, places), w: NODE_WIDTH, h: heights[node.id] ?? 0 }));
  const origin = { x: Math.round((center.x - NODE_WIDTH / 2) / GRID) * GRID, y: Math.round((center.y - height / 2) / GRID) * GRID };
  const free = (spot) => !boxes.some((box) => overlaps({ ...spot, w: NODE_WIDTH, h: height }, box, GRID));
  if (free(origin)) return origin;
  for (let ring = 1; ring <= 40; ring += 1) {
    const step = GRID * 2;
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const spot = { x: origin.x + dx * step * 2, y: origin.y + dy * step };
        if (free(spot)) return spot;
      }
    }
  }
  return origin;
}

export function minimapOf(box, viewport, camera) {
  if (!box) return { scale: 1, offset: { x: 0, y: 0 }, view: null };
  const view = { x: -camera.x / camera.z, y: -camera.y / camera.z, w: viewport.width / camera.z, h: viewport.height / camera.z };
  const left = Math.min(box.x, view.x);
  const top = Math.min(box.y, view.y);
  const right = Math.max(box.x + box.w, view.x + view.w);
  const bottom = Math.max(box.y + box.h, view.y + view.h);
  const scale = Math.min((MAP.width - 2 * MAP.pad) / Math.max(right - left, 1), (MAP.height - 2 * MAP.pad) / Math.max(bottom - top, 1));
  const offset = { x: MAP.pad - left * scale, y: MAP.pad - top * scale };
  return { scale, offset, view: { x: view.x * scale + offset.x, y: view.y * scale + offset.y, w: view.w * scale, h: view.h * scale } };
}

export function fromMinimap(point, map, viewport, camera) {
  const world = { x: (point.x - map.offset.x) / map.scale, y: (point.y - map.offset.y) / map.scale };
  return { ...camera, x: viewport.width / 2 - world.x * camera.z, y: viewport.height / 2 - world.y * camera.z };
}
