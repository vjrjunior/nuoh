import { beforeEach, expect, test } from "bun:test";
import { herdr } from "./app-mocks";

const { openCanvas, CANVAS_REQUEST } = await import("../lib/open-canvas.js");

let ran: [string, unknown][];
let shared: Record<string, any>;

beforeEach(() => {
  ran = [];
  shared = {};
  Object.assign(herdr, {
    run: (name: string, args?: unknown) => ran.push([name, args]),
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

test("opening a canvas writes the request with the path made plain, then shows the Canvas view", () => {
  openCanvas("/r/./docs//flow.canvas");
  expect(shared[CANVAS_REQUEST]).toMatchObject({ file: "/r/docs/flow.canvas" });
  expect(typeof shared[CANVAS_REQUEST].at).toBe("number");
  expect(ran).toEqual([["layout.select", { stack: "views", child: "canvas" }]]);
});
