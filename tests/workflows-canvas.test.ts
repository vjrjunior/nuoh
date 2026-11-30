import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./helpers";
import "./app-mocks";

const { EDGE, NODE_WIDTH } = await import("../kit/kit.js");
const { heightsOf } = await import("../mods/workflows/logic.js");
const {
  bounds,
  centerCamera,
  clampZoom,
  curve,
  distanceTo,
  edgeRoutes,
  FIT_MARGIN,
  fit,
  freeSpot,
  cometAt,
  ease,
  GROUP,
  groupBoxes,
  lerpCamera,
  lerpPlaces,
  noteBox,
  simplify,
  guides,
  rectOf,
  touching,
  fromMinimap,
  gridLines,
  hitEdge,
  inPort,
  menuAnchor,
  menuSpot,
  midpoint,
  minimapOf,
  nodeHeight,
  outPort,
  placesOf,
  PORT_REACH,
  pullTarget,
  screenSegments,
  selectionBox,
  TIDY,
  tidy,
  toScreen,
  toWorld,
  zoomAt,
  ZOOM,
} = await import("../mods/workflows/canvas.js");

const FLOW = JSON.parse(readFileSync(join(repo, "tests/fixtures/workflows/implement-review.json"), "utf8"));
const heights = heightsOf(FLOW, {});

function boxesOverlap(places: Record<string, { x: number; y: number }>, all: Record<string, number>) {
  const ids = Object.keys(places);
  for (const a of ids)
    for (const b of ids) {
      if (a >= b) continue;
      const p = places[a];
      const q = places[b];
      if (p.x < q.x + NODE_WIDTH && q.x < p.x + NODE_WIDTH && p.y < q.y + all[b] && q.y < p.y + all[a]) return [a, b];
    }
  return null;
}

describe("the camera", () => {
  test("world and screen points go back and forth", () => {
    const camera = { x: 120, y: -40, z: 1.5 };
    const point = { x: 33, y: 71 };
    expect(toWorld(toScreen(point, camera), camera)).toEqual(point);
    expect(toScreen({ x: 10, y: 10 }, camera)).toEqual({ x: 135, y: -25 });
  });

  test("zooming keeps the point under the pointer still, between 25% and 200%", () => {
    const camera = { x: 50, y: 20, z: 1 };
    const pointer = { x: 400, y: 300 };
    const before = toWorld(pointer, camera);
    const next = zoomAt(camera, 1.7, pointer);
    expect(toWorld(pointer, next).x).toBeCloseTo(before.x);
    expect(toWorld(pointer, next).y).toBeCloseTo(before.y);
    expect(zoomAt(camera, 9, pointer).z).toBe(ZOOM.max);
    expect(clampZoom(0.01)).toBe(ZOOM.min);
    expect([ZOOM.min, ZOOM.max]).toEqual([0.25, 2]);
  });

  test("fit centres the whole graph with a margin and never zooms past 100%", () => {
    const box = { x: 0, y: 0, w: 2000, h: 400 };
    const camera = fit(box, { width: 1064, height: 600 });
    expect(camera.z).toBeCloseTo((1064 - 2 * FIT_MARGIN) / 2000);
    const left = toScreen({ x: 0, y: 0 }, camera);
    const right = toScreen({ x: 2000, y: 400 }, camera);
    expect(left.x).toBeCloseTo(FIT_MARGIN);
    expect(1064 - right.x).toBeCloseTo(FIT_MARGIN);
    expect((left.y + right.y) / 2).toBeCloseTo(300);
    expect(fit({ x: 0, y: 0, w: 100, h: 100 }, { width: 1000, height: 800 }).z).toBe(1);
    expect(fit(null, { width: 0, height: 0 })).toEqual({ x: FIT_MARGIN, y: FIT_MARGIN, z: 1 });
  });

  test("centring on a step puts its middle in the view's middle, zoomed in to at least 75%", () => {
    const viewport = { width: 1000, height: 600 };
    const camera = centerCamera({ x: 100, y: 50 }, 120, viewport, { x: 0, y: 0, z: 0.5 });
    expect(camera.z).toBe(0.75);
    const middle = toScreen({ x: 100 + NODE_WIDTH / 2, y: 50 + 60 }, camera);
    expect(middle.x).toBeCloseTo(500);
    expect(middle.y).toBeCloseTo(300);
    expect(centerCamera({ x: 0, y: 0 }, 0, viewport, { x: 0, y: 0, z: 1.5 }).z).toBe(1.5);
  });

  test("a step's menu opens above it, centred on it, and a menu stays 8px inside the view", () => {
    const camera = { x: 10, y: 20, z: 2 };
    expect(menuAnchor({ x: 100, y: 100 }, camera)).toEqual({ x: 210 + NODE_WIDTH - 130, y: 172 });
    expect(menuAnchor(undefined, camera)).toEqual({ x: 16, y: 16 });
    const viewport = { width: 800, height: 600 };
    expect(menuSpot({ x: 100, y: 100 }, viewport, 260, 300)).toEqual({ x: 100, y: 100 });
    expect(menuSpot({ x: 700, y: 500 }, viewport, 260, 300)).toEqual({ x: 532, y: 292 });
    expect(menuSpot({ x: -40, y: -10 }, viewport, 260, 300)).toEqual({ x: 8, y: 8 });
  });
});

describe("connections", () => {
  test("a connection's segments are drawn in screen pixels", () => {
    const camera = { x: 10, y: 20, z: 2 };
    const segments = [
      { line: true, from: { x: 0, y: 0 }, to: { x: 5, y: 5 } },
      { line: false, from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, c1: { x: 5, y: 0 }, c2: { x: 5, y: 4 } },
    ];
    expect(screenSegments(segments, camera)).toEqual([
      { line: true, from: { x: 10, y: 20 }, to: { x: 20, y: 30 }, c1: null, c2: null },
      { line: false, from: { x: 10, y: 20 }, to: { x: 30, y: 20 }, c1: { x: 20, y: 20 }, c2: { x: 20, y: 28 } },
    ]);
  });

  test("a pulled connection lands on the step under the pointer, or within 18 screen pixels of its input", () => {
    const nodes = [
      { id: "a", agent: ["claude"], task: "x" },
      { id: "b", run: ["ls"] },
    ];
    const places = { a: { x: 0, y: 0 }, b: { x: 600, y: 0 } };
    const tall = { a: 100, b: 80 };
    const port = inPort(nodes[1], places.b);
    expect(pullTarget(nodes, places, tall, { x: 650, y: 40 }, 1)).toBe("b");
    expect(pullTarget(nodes, places, tall, { x: 20, y: 90 }, 1)).toBe("a");
    expect(pullTarget(nodes, places, tall, { x: port.x - PORT_REACH + 1, y: port.y }, 1)).toBe("b");
    expect(pullTarget(nodes, places, tall, { x: port.x - PORT_REACH - 1, y: port.y }, 1)).toBeNull();
    expect(pullTarget(nodes, places, tall, { x: port.x - 10, y: port.y }, 2)).toBeNull();
    expect(pullTarget(nodes, places, tall, { x: 650, y: 200 }, 1)).toBeNull();
  });

  test("a curve leaves and enters level, bending at least 48px", () => {
    const near = curve({ x: 0, y: 0 }, { x: 40, y: 100 });
    expect(near.c1).toEqual({ x: EDGE.bend, y: 0 });
    expect(near.c2).toEqual({ x: 40 - EDGE.bend, y: 100 });
    const far = curve({ x: 0, y: 0 }, { x: 400, y: 0 });
    expect(far.c1.x).toBe(200);
  });

  test("ports sit on the card's sides, a condition's two outputs on its yes and no rows", () => {
    const place = { x: 100, y: 50 };
    const agent = FLOW.nodes.find((node: { id: string }) => node.id === "implement");
    const clean = FLOW.nodes.find((node: { id: string }) => node.id === "clean");
    expect(inPort(agent, place)).toEqual({ x: 100, y: 96 });
    expect(outPort(agent, place, null)).toEqual({ x: 400, y: 96 });
    const yes = outPort(clean, place, "yes");
    const no = outPort(clean, place, "no");
    expect(yes.x).toBe(400);
    expect(no.y - yes.y).toBe(30);
  });

  test("a loop goes under every step it runs again, then back into its target", () => {
    const places = tidy(FLOW, heights);
    const routes = edgeRoutes(FLOW, places, heights);
    const loop = routes.find((route: { loop: boolean }) => route.loop);
    expect(loop.edge).toMatchObject({ from: "fix", to: "test", max: 3 });
    const floor = Math.max(...["test", "review", "clean", "fix"].map((id) => places[id].y + heights[id]));
    expect(loop.badge.y).toBeGreaterThan(floor);
    expect(loop.segments.at(-1).to).toEqual(inPort({ id: "test" }, places.test));
    expect(routes.filter((route: { loop: boolean }) => !route.loop)).toHaveLength(FLOW.edges.length - 1);
  });

  test("a click within 14 screen px of a connection hits it, whatever the zoom", () => {
    const places = tidy(FLOW, heights);
    const routes = edgeRoutes(FLOW, places, heights);
    const first = routes[0];
    const on = midpoint(first.segments);
    expect(distanceTo(first.segments, on)).toBeLessThan(1);
    expect(hitEdge(routes, on, 1)).toBe(first.edge.index);
    expect(hitEdge(routes, { x: on.x, y: on.y - 12 }, 1)).toBe(first.edge.index);
    expect(hitEdge(routes, { x: on.x, y: on.y - 12 }, 2)).toBeNull();
    expect(hitEdge(routes, { x: -5000, y: -5000 }, 1)).toBeNull();
  });
});

describe("placing nodes", () => {
  test("tidy puts each step a column after its furthest input, without overlaps", () => {
    const places = tidy(FLOW, heights);
    const column = (id: string) => places[id].x / (NODE_WIDTH + TIDY.column);
    expect(["start", "implement", "test", "review", "clean"].map(column)).toEqual([0, 1, 2, 3, 4]);
    expect(column("ship")).toBe(5);
    expect(column("fix")).toBe(5);
    expect(column("pr")).toBe(6);
    expect(boxesOverlap(places, heights)).toBeNull();
  });

  test("steps side by side share a column and a join waits a column after both", () => {
    const wide = {
      nodes: [{ id: "start", start: {} }, { id: "a", run: ["x"] }, { id: "b", run: ["x"] }, { id: "c", run: ["x"] }, { id: "join", run: ["x"] }],
      edges: [
        { from: "start", to: "a" },
        { from: "start", to: "b" },
        { from: "a", to: "c" },
        { from: "c", to: "join" },
        { from: "b", to: "join" },
      ],
    };
    const all = heightsOf(wide, {});
    const places = tidy(wide, all);
    expect(places.a.x).toBe(places.b.x);
    expect(places.join.x).toBeGreaterThan(places.c.x);
    expect(boxesOverlap(places, all)).toBeNull();
  });

  test("a step's at is kept; the ones without are tidied", () => {
    const some = { ...FLOW, nodes: FLOW.nodes.map(({ at, ...node }: { id: string; at: number[] }) => (node.id === "review" ? { ...node, at: [5, 7] } : node)) };
    const places = placesOf(some, heights);
    expect(places.review).toEqual({ x: 5, y: 7 });
    expect(places.start).toEqual(tidy(some, heights).start);
  });

  test("a new node goes where nothing is, nearest the middle", () => {
    const nodes = [{ id: "a" }];
    const places = { a: { x: -150, y: -100 } };
    const spot = freeSpot(nodes, places, { a: 200 }, { x: 0, y: 0 });
    const clear = spot.x >= 150 + 24 || spot.x + NODE_WIDTH <= -150 - 24 || spot.y >= 100 + 24 || spot.y + 200 <= -100 - 24;
    expect(clear).toBe(true);
    expect(freeSpot([], {}, {}, { x: 0, y: 0 })).toEqual({ x: -144, y: -96 });
  });

  test("heights follow what a node shows", () => {
    const agent = { id: "a", agent: ["claude"], task: "" };
    expect(nodeHeight(agent, { result: true })).toBeGreaterThan(nodeHeight(agent));
    expect(nodeHeight({ id: "s", start: {} }, { inputs: 2 })).toBeGreaterThan(nodeHeight({ id: "s", start: {} }));
    expect(nodeHeight({ id: "g", approve: "Go?" }, { waiting: true })).toBeGreaterThan(nodeHeight({ id: "g", approve: "Go?" }));
  });

  test("the grid's dots stay at least 20px apart on screen", () => {
    const grid = gridLines({ width: 800, height: 600 }, { x: 10, y: 5, z: 0.25 });
    expect(grid.spacing).toBeGreaterThanOrEqual(20);
    expect(grid.rows.every((y: number) => y >= 0 && y < 600)).toBe(true);
    expect(grid.startX).toBeLessThan(grid.spacing);
  });

  test("the minimap shows the graph and the view, and a click there centres the camera", () => {
    const places = tidy(FLOW, heights);
    const box = bounds(FLOW.nodes, places, heights);
    const viewport = { width: 1000, height: 700 };
    const camera = { x: 0, y: 0, z: 1 };
    const map = minimapOf(box, viewport, camera);
    expect(map.view.w).toBeLessThanOrEqual(200);
    const target = { x: map.offset.x + 500 * map.scale, y: map.offset.y + 100 * map.scale };
    const moved = fromMinimap(target, map, viewport, camera);
    const centre = toWorld({ x: 500, y: 350 }, moved);
    expect(centre.x).toBeCloseTo(500);
    expect(centre.y).toBeCloseTo(100);
  });
});

describe("selecting and lining up", () => {
  test("the selection's box wraps the chosen steps and notes", () => {
    const scene = { places: { a: { x: 0, y: 0 }, b: { x: 400, y: 100 } }, heights: { a: 120, b: 80 }, workflow: { notes: [{ id: "n", kind: "note", at: [-50, 300], size: [160, 104] }] } };
    expect(selectionBox({ nodes: ["a", "b"], notes: [] }, scene)).toEqual({ x: 0, y: 0, w: 400 + NODE_WIDTH, h: 180 });
    expect(selectionBox({ nodes: ["a"], notes: ["n"] }, scene)).toEqual({ x: -50, y: 0, w: NODE_WIDTH + 50, h: 404 });
    expect(selectionBox({ nodes: ["gone"], notes: ["gone"] }, scene)).toBeNull();
  });

  test("a group's box wraps its steps with a margin and room for its title", () => {
    const places = { a: { x: 0, y: 0 }, b: { x: 400, y: 100 } };
    expect(groupBoxes([{ id: "g", title: "Pair", nodes: ["a", "b", "gone"] }], places, { a: 120, b: 80 })).toEqual([{ id: "g", title: "Pair", nodes: ["a", "b", "gone"], x: -GROUP.pad, y: -GROUP.pad - GROUP.title, w: 700 + 2 * GROUP.pad, h: 180 + 2 * GROUP.pad + GROUP.title }]);
    expect(groupBoxes([{ id: "g", nodes: ["gone"] }], places, {})).toEqual([]);
  });

  test("the marquee picks what it touches, from either corner", () => {
    const boxes = { a: { x: 0, y: 0, w: 300, h: 100 }, b: { x: 400, y: 0, w: 300, h: 100 } };
    expect(touching(rectOf({ x: 350, y: 50 }, { x: 290, y: 200 }), boxes)).toEqual(["a"]);
    expect(touching(rectOf({ x: -10, y: -10 }, { x: 800, y: 20 }), boxes)).toEqual(["a", "b"]);
    expect(touching(rectOf({ x: 320, y: 0 }, { x: 380, y: 300 }), boxes)).toEqual([]);
  });

  test("a guide shows within 6 screen pixels of an edge or a centre and says how far to move", () => {
    const others = [{ x: 0, y: 0, w: 300, h: 100 }];
    const near = guides({ x: 4, y: 300, w: 300, h: 60 }, others, 1);
    expect(near).toEqual({ dx: -4, dy: 0, lines: [{ axis: "x", at: 0, from: 0, to: 360 }] });
    expect(guides({ x: 500, y: 23, w: 300, h: 60 }, others, 1)).toEqual({ dx: 0, dy: -3, lines: [{ axis: "y", at: 50, from: 0, to: 800 }] });
    expect(guides({ x: 9, y: 300, w: 300, h: 60 }, others, 1).lines).toEqual([]);
    expect(guides({ x: 9, y: 300, w: 300, h: 60 }, others, 0.5).dx).toBe(-9);
  });
});

describe("notes on the canvas", () => {
  test("each kind has a box, ink around its points and text by its lines", () => {
    expect(noteBox({ kind: "note", at: [8, 16], size: [160, 104] })).toEqual({ x: 8, y: 16, w: 160, h: 104 });
    expect(noteBox({ kind: "ink", points: [[10, 40], [30, 0], [20, 10]] })).toEqual({ x: 10, y: 0, w: 20, h: 40 });
    expect(noteBox({ kind: "text", at: [0, 0], text: "Review stage\nand ship" })).toEqual({ x: 0, y: 0, w: 108, h: 44 });
    expect(groupBoxes([{ id: "g", nodes: ["n"] }], {}, {}, { n: { x: 0, y: 0, w: 100, h: 50 } })[0]).toMatchObject({ x: -GROUP.pad, w: 100 + 2 * GROUP.pad });
  });

  test("ink keeps the points that bend it more than 1.5px", () => {
    expect(simplify([[0, 0], [5, 0.5], [10, 1], [10, 10]], 1.5)).toEqual([[0, 0], [10, 1], [10, 10]]);
    expect(simplify([[0, 0], [5, 1], [10, 0]], 1.5)).toEqual([[0, 0], [10, 0]]);
  });
});

describe("motion", () => {
  test("a glide eases out from where it was to where it goes", () => {
    expect([0, 0.5, 1, 2].map(ease)).toEqual([0, 0.875, 1, 1]);
    expect(lerpCamera({ x: 0, y: 0, z: 1 }, { x: 100, y: -40, z: 2 }, 0.5)).toEqual({ x: 50, y: -20, z: 1.5 });
    expect(lerpPlaces({ a: { x: 0, y: 0 } }, { a: { x: 80, y: 40 }, b: { x: 5, y: 5 } }, 0.25)).toEqual({ a: { x: 20, y: 10 }, b: { x: 5, y: 5 } });
  });

  test("the comet steps along the curve's points with a trail, and flips its lap when it starts over", () => {
    const points = [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }));
    expect(cometAt(points, 0, 90)).toEqual({ index: 0, lap: 0, point: { x: 0, y: 0 }, trail: [{ x: 3, y: 0 }, { x: 1, y: 0 }] });
    expect(cometAt(points, 90 * 7, 90)).toMatchObject({ index: 2, lap: 1, point: { x: 2, y: 0 } });
    expect(cometAt(points.slice(0, 1), 0, 90)).toBeNull();
  });
});
