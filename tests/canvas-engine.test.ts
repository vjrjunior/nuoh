import { describe, expect, test } from "bun:test";
import { centerBox, clampZoom, FIT_MARGIN, fit, gridLines, guides, nearestRoute, rectOf, screenSegments, toScreen, toWorld, touching, zoomAt, ZOOM } from "../lib/canvas/geometry.js";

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

  test("centring on a box puts its middle in the view's middle, zoomed in to at least 75%", () => {
    const viewport = { width: 1000, height: 600 };
    const camera = centerBox({ x: 100, y: 50, w: 200, h: 120 }, viewport, { x: 0, y: 0, z: 0.5 });
    expect(camera.z).toBe(0.75);
    const middle = toScreen({ x: 200, y: 110 }, camera);
    expect(middle.x).toBeCloseTo(500);
    expect(middle.y).toBeCloseTo(300);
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

  test("the nearest connection within 14 screen px is hit, whatever the zoom", () => {
    const near = { id: "near", segments: [{ line: true, from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }] };
    const far = { id: "far", segments: [{ line: true, from: { x: 0, y: 10 }, to: { x: 100, y: 10 } }] };
    expect(nearestRoute([far, near], { x: 50, y: 3 }, 1)?.id).toBe("near");
    expect(nearestRoute([near], { x: 50, y: 12 }, 1)?.id).toBe("near");
    expect(nearestRoute([near], { x: 50, y: 12 }, 2)).toBeNull();
  });
});

describe("the board", () => {
  test("the grid's dots stay at least 20px apart on screen", () => {
    const grid = gridLines({ width: 800, height: 600 }, { x: 10, y: 5, z: 0.25 });
    expect(grid.spacing).toBeGreaterThanOrEqual(20);
    expect(grid.rows.every((y: number) => y >= 0 && y < 600)).toBe(true);
    expect(grid.startX).toBeLessThan(grid.spacing);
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
