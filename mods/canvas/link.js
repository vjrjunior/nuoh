import { openCanvas } from "../../lib/open-canvas.js";

export function handleLink({ link }) {
  if (link.kind !== "file" || !link.path) return "pass";
  openCanvas(link.path);
  return "handled";
}
