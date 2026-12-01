export const GRID = 24;
export const ZOOM = { min: 0.25, max: 2, step: 1.2 };
export const FIT_MARGIN = 64;
export const MAP = { width: 200, height: 128, pad: 8 };
export const GUIDE_PX = 6;
export const EDGE_HIT = 14;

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

export function centerBox(box, viewport, camera) {
  const z = Math.max(camera.z, 0.75);
  return { z, x: viewport.width / 2 - (box.x + box.w / 2) * z, y: viewport.height / 2 - (box.y + box.h / 2) * z };
}

export function menuSpot(at, viewport, width, height) {
  return { x: Math.max(8, Math.min(at.x, viewport.width - width - 8)), y: Math.max(8, Math.min(at.y, viewport.height - height - 8)) };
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

export function nearestRoute(routes, point, z) {
  let best = null;
  for (const route of routes) {
    const distance = distanceTo(route.segments, point) * z;
    if (distance <= EDGE_HIT && (!best || distance < best.distance)) best = { route, distance };
  }
  return best?.route ?? null;
}

export function rectOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function touching(rect, boxes) {
  return Object.entries(boxes)
    .filter(([, box]) => box.x < rect.x + rect.w && box.x + box.w > rect.x && box.y < rect.y + rect.h && box.y + box.h > rect.y)
    .map(([id]) => id);
}

export function boxAround(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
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

export function fit(box, viewport) {
  if (!box || !viewport.width || !viewport.height) return { x: FIT_MARGIN, y: FIT_MARGIN, z: 1 };
  const z = clampZoom(Math.min(1, (viewport.width - 2 * FIT_MARGIN) / Math.max(box.w, 1), (viewport.height - 2 * FIT_MARGIN) / Math.max(box.h, 1)));
  return { z, x: (viewport.width - box.w * z) / 2 - box.x * z, y: (viewport.height - box.h * z) / 2 - box.y * z };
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

export function visibleRect(viewport, camera, margin = 0) {
  return { x: -camera.x / camera.z - margin, y: -camera.y / camera.z - margin, w: viewport.width / camera.z + 2 * margin, h: viewport.height / camera.z + 2 * margin };
}

export function overlapping(a, b) {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}
