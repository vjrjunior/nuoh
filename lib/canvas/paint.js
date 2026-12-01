import { div, PathBuilder } from "gpui-kit";
import { gridLines, rectOf, toScreen } from "./geometry.js";

export function paintPaths(groups) {
  return Object.entries(groups)
    .filter(([, group]) => group.segments.length)
    .map(([key, group]) => {
      let builder = PathBuilder.stroke(group.look.width * group.z);
      if (group.look.dash) builder = builder.dash_array(group.look.dash.map((one) => one * group.z));
      for (const seg of group.segments) {
        builder = builder.move_to(seg.from.x, seg.from.y);
        builder = seg.line ? builder.line_to(seg.to.x, seg.to.y) : builder.cubic_bezier_to(seg.to.x, seg.to.y, seg.c1.x, seg.c1.y, seg.c2.x, seg.c2.y);
      }
      const painted = window.paint_path(builder.build(), group.look.color).absolute().left(0).top(0).size_full();
      return key === "running" ? painted.loop("opacity", { from: 0.45, to: 1, period: 1200 }) : painted;
    });
}

export function paintPolygons(polygons, { fill = null, stroke = null, width = 1 }) {
  if (!polygons.length) return [];
  const build = (builder) => polygons.reduce((path, points) => path.add_polygon(points, true), builder).build();
  const out = [];
  if (fill) out.push(window.paint_path(build(PathBuilder.fill()), fill).absolute().left(0).top(0).size_full());
  if (stroke) out.push(window.paint_path(build(PathBuilder.stroke(width)), stroke).absolute().left(0).top(0).size_full());
  return out;
}

export function gridLayer(viewport, camera, t) {
  const grid = gridLines(viewport, camera);
  if (!grid.rows.length || !viewport.width) return null;
  let builder = PathBuilder.stroke(1.6).dash_array([1.6, grid.spacing - 1.6]);
  for (const y of grid.rows) builder = builder.move_to(grid.startX - 0.8, y).line_to(viewport.width, y);
  return window.paint_path(builder.build(), t.foreground + "1C").absolute().left(0).top(0).size_full();
}

export function overLayer(prefix, view, camera, t) {
  const out = [];
  if (view.marquee) {
    const rect = rectOf(view.marquee.from, view.marquee.to);
    out.push(div().id(`${prefix}-marquee`).absolute().left(rect.x).top(rect.y).w(rect.w).h(rect.h).rounded(2).bg(t.accent + "1F").border_1().border_color(t.accent));
  }
  for (const [index, line] of (view.guideLines ?? []).entries()) {
    const at = toScreen(line.axis === "x" ? { x: line.at, y: line.from } : { x: line.from, y: line.at }, camera);
    const length = (line.to - line.from) * camera.z;
    out.push(div().id(`${prefix}-guide-${index}`).absolute().left(at.x).top(at.y).w(line.axis === "x" ? 1 : length).h(line.axis === "x" ? length : 1).bg(t.accent));
  }
  return out;
}
