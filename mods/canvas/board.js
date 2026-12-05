import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { fileIcon } from "../../kit/file-icons.js";
import { boardCard, boardColor, EDGE, edgeLabel, fileCard, groupBox, imageCard, linkCard, minimap, shapeLook, TEXT, zoomBar } from "../../kit/kit.js";
import { minimapOf, screenSegments, toScreen } from "../../lib/canvas/geometry.js";
import { paintPaths, paintPolygons } from "../../lib/canvas/paint.js";
import { folderOf, nameOf } from "../../lib/paths.js";
import { ARROW, arrowHead, diamondPoints, ellipsePoints, isBareText, labelSpot, linkParts, shapeOf } from "./logic.js";
import { isImageFile } from "./picture.js";

const LABEL_CHAR = 6.4;

function screenBox(box, camera) {
  const at = toScreen(box, camera);
  return { x: at.x, y: at.y, w: box.w * camera.z, h: box.h * camera.z };
}

function holder(view, node, at, el) {
  return div()
    .id(`canvas-node-${node.id}`)
    .absolute()
    .left(at.x)
    .top(at.y)
    .when(view.nodeEvents != null, (holder) => view.nodeEvents(holder, node))
    .child(el);
}

function textBody(view, node, scene, t) {
  if (view.editingText?.(node.id)) return view.textEditor(node, scene, t);
  return div().w_full().child(TextView.markdown(`canvas-md-${node.id}`, node.text ?? ""));
}

function textNode(view, node, scene, t) {
  const z = scene.camera.z;
  const box = screenBox(scene.boxes[node.id], scene.camera);
  const selected = view.isSelected(node.id);
  const shape = shapeOf(node);
  const out = [];
  if (shape !== "rectangle") {
    const look = shapeLook(node.color, selected, t);
    const points = (shape === "circle" ? ellipsePoints(box) : diamondPoints(box)).map(([x, y]) => [x, y]);
    out.push(...paintPolygons([points], { fill: look.fill, stroke: look.stroke, width: look.width * z }));
  }
  const center = shape !== "rectangle" || node.styleAttributes?.textAlign === "center";
  const inset = shape === "diamond" ? 0.2 : shape === "circle" ? 0.12 : 0;
  const inner = { x: box.x + box.w * inset, y: box.y + box.h * inset, w: box.w * (1 - 2 * inset), h: box.h * (1 - 2 * inset) };
  const card = boardCard(`canvas-card-${node.id}`, { body: textBody(view, node, scene, t), color: node.color ?? null, w: inner.w, h: inner.h, selected: selected && shape === "rectangle", bare: isBareText(node), center, shaped: shape !== "rectangle" }, t, z);
  out.push(holder(view, node, inner, card));
  return out;
}

function fileNode(view, node, scene, t) {
  const z = scene.camera.z;
  const box = screenBox(scene.boxes[node.id], scene.camera);
  const path = view.filePath(node.file);
  const picture = isImageFile(node.file) ? view.pictureOf?.(path) : undefined;
  const look = { color: node.color ?? null, w: box.w, h: box.h, selected: view.isSelected(node.id) };
  const card = picture ? imageCard(`canvas-card-${node.id}`, { picture, ...look }, t, z) : fileCard(`canvas-card-${node.id}`, { name: nameOf(node.file), folder: folderOf(node.file), picture: fileIcon(path), missing: picture === null, ...look }, t, z);
  return [holder(view, node, box, card)];
}

function linkNode(view, node, scene, t) {
  const z = scene.camera.z;
  const box = screenBox(scene.boxes[node.id], scene.camera);
  const parts = linkParts(node.url);
  const card = view.editingUrl?.(node.id)
    ? boardCard(`canvas-card-${node.id}`, { body: view.urlEditor(t, z), color: node.color ?? null, w: box.w, h: box.h, selected: true, center: true }, t, z)
    : linkCard(`canvas-card-${node.id}`, { host: parts.host || "Double-click to add a link", rest: parts.rest, color: node.color ?? null, w: box.w, h: box.h, selected: view.isSelected(node.id) }, t, z);
  return [holder(view, node, box, card)];
}

function groupNode(view, node, scene, t) {
  const z = scene.camera.z;
  const box = screenBox(scene.boxes[node.id], scene.camera);
  const title = view.renamingGroup?.(node.id) ? view.groupEditor(t, z) : (node.label ?? "");
  const card = groupBox(`canvas-card-${node.id}`, { title, w: box.w, h: box.h, selected: view.isSelected(node.id), color: boardColor(node.color, t)?.color ?? null, onTitleDown: view.pressGroupTitle ? (event, cx) => view.pressGroupTitle(node.id, event, cx) : null }, t, z);
  return [holder(view, node, box, card)];
}

export function nodeLayer(view, scene, t, groups) {
  const out = [];
  for (const node of scene.board.nodes) {
    if ((node.type === "group") !== groups || !scene.shown.has(node.id)) continue;
    if (node.type === "group") out.push(...groupNode(view, node, scene, t));
    else if (node.type === "file") out.push(...fileNode(view, node, scene, t));
    else if (node.type === "link") out.push(...linkNode(view, node, scene, t));
    else out.push(...textNode(view, node, scene, t));
  }
  return out;
}

export function edgeLayer(view, scene, t) {
  const camera = scene.camera;
  const z = camera.z;
  const groups = {};
  const heads = {};
  const labels = [];
  for (const route of scene.routes) {
    if (!route.shown) continue;
    const edge = route.edge;
    const selected = view.sel?.edge === edge.id;
    const color = selected ? t.accent : (boardColor(edge.color, t)?.color ?? t.muted);
    const width = selected ? EDGE.selected : EDGE.width;
    (groups[`${color}|${width}`] ??= { look: { color, width, dash: null }, z, segments: [] }).segments.push(...screenSegments(route.segments, camera));
    const ends = [(edge.toEnd ?? "arrow") === "arrow" ? [route.to, route.toSide] : null, edge.fromEnd === "arrow" ? [route.from, route.fromSide] : null].filter(Boolean);
    for (const [point, side] of ends) (heads[color] ??= []).push(arrowHead(toScreen(point, camera), side, ARROW * z));
    if (!edge.label && !view.editingLabel?.(edge.id)) continue;
    const at = toScreen(labelSpot(route), camera);
    const width_ = ((edge.label ?? "").length * LABEL_CHAR + 14) * z;
    const body = view.editingLabel?.(edge.id) ? view.labelEditor(t, z) : edgeLabel(`canvas-edge-text-${edge.id}`, { text: edge.label, selected }, t, z);
    labels.push(
      div()
        .id(`canvas-edge-label-${edge.id}`)
        .absolute()
        .left(at.x - width_ / 2)
        .top(at.y - (TEXT.md + 8) * z * 0.5)
        .when(view.labelEvents != null, (el) => view.labelEvents(el, edge))
        .child(body),
    );
  }
  if (view.pull?.screen) {
    const pull = view.pull;
    (groups.pull ??= { look: { color: pull.refused ? t.blocked : t.accent, width: EDGE.width, dash: EDGE.dash }, z, segments: [] }).segments.push(...screenSegments(pull.screen.segments, { x: 0, y: 0, z: 1 }));
  }
  const painted = Object.entries(heads).flatMap(([color, polygons]) => paintPolygons(polygons, { fill: color }));
  return { paths: [...paintPaths(groups), ...painted], labels };
}

function mapBlocks(view, scene, map, t) {
  return scene.board.nodes.map((node) => {
    const box = scene.boxes[node.id];
    const color = view.isSelected(node.id) ? t.accent : node.type === "group" ? t.foreground + "14" : (boardColor(node.color, t)?.color ?? t.muted) + "66";
    return { x: box.x * map.scale + map.offset.x, y: box.y * map.scale + map.offset.y, w: box.w * map.scale, h: box.h * map.scale, color };
  });
}

export function zoomLayer(view, scene, t) {
  const items = [
    div()
      .id("canvas-zoom")
      .absolute()
      .left(16)
      .bottom(16)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(
        zoomBar(
          "canvas-zoom-bar",
          {
            percent: scene.camera.z * 100,
            minimap: view.showMap,
            onOut: (cx) => view.zoomBy(1 / 1.2, cx),
            onIn: (cx) => view.zoomBy(1.2, cx),
            onPercent: (cx) => view.fitView(cx),
            onFit: (cx) => view.fitView(cx),
            onMinimap: (cx) => view.toggleMap(cx),
          },
          t,
        ),
      ),
  ];
  if (view.showMap && scene.box) {
    const map = minimapOf(scene.box, scene.viewport, scene.camera);
    items.push(div().id("canvas-map").absolute().left(16).bottom(58).child(minimap("canvas-minimap", { blocks: mapBlocks(view, scene, map, t), view: map.view, onClick: (event, cx) => view.mapClick(event, map, cx) }, t)));
  }
  return items;
}
