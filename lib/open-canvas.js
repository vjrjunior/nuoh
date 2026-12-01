import { run, setShared } from "herdr";
import { normalPath } from "./paths.js";

export const CANVAS_REQUEST = "canvas.request";
export const CANVAS_VIEW = { stack: "views", child: "canvas" };

export function openCanvas(path) {
  setShared(CANVAS_REQUEST, { file: normalPath(path), at: Date.now() });
  run("layout.select", CANVAS_VIEW);
}
