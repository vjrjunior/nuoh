import { describe, expect, test } from "bun:test";
import {
  addNode,
  arrowHead,
  askHeight,
  askMessage,
  listHeight,
  newPopupHeight,
  repoAgents,
  connect,
  dragSet,
  duplicateItems,
  marqueeIds,
  moveNodes,
  nextId,
  removeItems,
  resizedBox,
  setColor,
  setEdge,
  setShape,
  boardsOf,
  checkCanvas,
  EMPTY_BOARD,
  edgeRoute,
  facingSides,
  groupMembers,
  isBareText,
  isShape,
  linkParts,
  listGroups,
  nearestSide,
  newBoardFile,
  nodeAt,
  parseCanvas,
  parseFileList,
  repoLabel,
  sceneOf,
  serializeCanvas,
  shapeOf,
  slug,
  withRecent,
} from "../mods/canvas/logic.js";
import { absoluteFile, boardSvg, EXPORT_MARGIN, exportTarget, imageMime, imageSize, isImageFile, markdownLines, parseShasum, pastedBox, pictureName, pngScale, wrapText } from "../mods/canvas/picture.js";

const ELSEWHERE = `{
\t"nodes":[
\t\t{"id":"6f0ad84f44ce9c17","type":"text","text":"# Auth\\nChecks the token","styleAttributes":{"shape":"diamond"},"x":-180,"y":-40,"width":250,"height":140,"color":"4"},
\t\t{"id":"a1c2","type":"file","file":"docs/plan.md","subpath":"#Goal","x":200,"y":-40,"width":400,"height":300},
\t\t{"id":"b3d4","type":"link","url":"https://jsoncanvas.org","x":200,"y":300,"width":400,"height":80,"pluginData":{"pinned":true}},
\t\t{"id":"c5e6","type":"group","label":"Login","background":"img.png","backgroundStyle":"cover","x":-220,"y":-120,"width":880,"height":560}
\t],
\t"edges":[
\t\t{"id":"0123","fromNode":"6f0ad84f44ce9c17","fromSide":"right","toNode":"a1c2","toSide":"left","toEnd":"arrow","color":"#ff8800","label":"reads"}
\t],
\t"metadata":{"version":"1.0-1.0","frontmatter":{}}
}`;

describe("JSON Canvas", () => {
  test("a file another editor wrote comes back the same after a save, unknown keys and key order included", () => {
    const { board, problems } = parseCanvas(ELSEWHERE);
    expect(problems).toEqual([]);
    const again = parseCanvas(serializeCanvas(board));
    expect(again.board).toEqual(JSON.parse(ELSEWHERE));
    expect(Object.keys(again.board.nodes[0])).toEqual(["id", "type", "text", "styleAttributes", "x", "y", "width", "height", "color"]);
    expect(Object.keys(again.board)).toEqual(["nodes", "edges", "metadata"]);
  });

  test("it is written with two spaces, the nodes first, then the edges", () => {
    const text = serializeCanvas({ edges: [], extra: 1, nodes: [{ id: "n1", type: "text", text: "a", x: 0, y: 0, width: 10, height: 10 }] });
    expect(text.startsWith('{\n  "nodes": [\n    {\n      "id": "n1"')).toBe(true);
    expect(text.indexOf('"edges"')).toBeLessThan(text.indexOf('"extra"'));
    expect(text.endsWith("}\n")).toBe(true);
    expect(EMPTY_BOARD).toBe('{\n  "nodes": [],\n  "edges": []\n}\n');
  });

  test("an empty file is an empty board, and a board without lists gets them", () => {
    expect(parseCanvas("").board).toEqual({ nodes: [], edges: [] });
    expect(parseCanvas("{}").board).toEqual({ nodes: [], edges: [] });
  });

  test("a file it can't draw says why, first problem first", () => {
    expect(parseCanvas("{ nope").problems[0]).toStartWith("not valid JSON");
    expect(parseCanvas("[]").problems).toEqual(["the file is not a JSON object"]);
    const node = (extra: Record<string, unknown>) => ({ id: "a", type: "text", text: "", x: 0, y: 0, width: 10, height: 10, ...extra });
    expect(checkCanvas({ nodes: [node({ type: "sticker" })] })).toEqual(['node "a" has an unknown type "sticker"']);
    expect(checkCanvas({ nodes: [node({ x: "1" })] })).toEqual(['node "a" has no x']);
    expect(checkCanvas({ nodes: [node({ color: "red" })] })).toEqual(['node "a" has a color it can\'t draw: "red"']);
    expect(checkCanvas({ nodes: [node({ type: "file" })] })).toEqual(['node "a" has no file']);
    expect(checkCanvas({ nodes: [node({}), node({})] })).toEqual(['two nodes or edges are named "a"']);
    expect(checkCanvas({ nodes: [node({})], edges: [{ id: "e", fromNode: "a", toNode: "b" }] })).toEqual(['edge "e" goes to "b", which is not a node']);
    expect(checkCanvas({ nodes: [node({})], edges: [{ id: "e", fromNode: "a", toNode: "a", toSide: "up" }] })).toEqual(['edge "e" has an unknown toSide "up"']);
  });
});

describe("drawing a board", () => {
  const box = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h });

  test("an edge without sides leaves and enters by the sides that face each other", () => {
    expect(facingSides(box(0, 0), box(300, 20))).toEqual({ from: "right", to: "left" });
    expect(facingSides(box(0, 0), box(10, -300))).toEqual({ from: "top", to: "bottom" });
    const route = edgeRoute({ fromNode: "a", toNode: "b" }, { a: box(0, 0), b: box(300, 0) });
    expect(route.from).toEqual({ x: 100, y: 25 });
    expect(route.to).toEqual({ x: 300, y: 25 });
    const sided = edgeRoute({ fromNode: "a", toNode: "b", fromSide: "bottom", toSide: "top" }, { a: box(0, 0), b: box(300, 0) });
    expect(sided.from).toEqual({ x: 50, y: 50 });
    expect(sided.segments[0].c1.y).toBeGreaterThan(50);
    expect(edgeRoute({ fromNode: "a", toNode: "gone" }, { a: box(0, 0) })).toBeNull();
  });

  test("an arrow's tip touches the node and its base sits outside it", () => {
    const [tip, left, right] = arrowHead({ x: 300, y: 25 }, "left", 10);
    expect(tip).toEqual([300, 25]);
    expect(left[0]).toBe(290);
    expect(right[0]).toBe(290);
    expect(Math.abs(left[1] - right[1])).toBe(10);
  });

  test("only the nodes near the view are drawn, and an edge between two far ones still is when it crosses the view", () => {
    const board = {
      nodes: [
        { id: "in", type: "text", x: 0, y: 0, width: 100, height: 100 },
        { id: "left", type: "text", x: -5000, y: 0, width: 100, height: 100 },
        { id: "right", type: "text", x: 5000, y: 0, width: 100, height: 100 },
      ],
      edges: [{ id: "e", fromNode: "left", toNode: "right" }],
    };
    const scene = sceneOf(board, { viewport: { width: 800, height: 600 }, camera: { x: 0, y: 0, z: 1 } });
    expect([...scene.shown]).toEqual(["in"]);
    expect(scene.routes[0].shown).toBe(true);
    expect(scene.box).toEqual({ x: -5000, y: 0, w: 10100, h: 100 });
  });

  test("a group holds the nodes inside its box, and a point picks the card on top before the group", () => {
    const board = {
      nodes: [
        { id: "g", type: "group", x: 0, y: 0, width: 500, height: 300 },
        { id: "a", type: "text", x: 20, y: 20, width: 100, height: 50 },
        { id: "out", type: "text", x: 450, y: 250, width: 100, height: 100 },
      ],
      edges: [],
    };
    expect(groupMembers(board, "g")).toEqual(["a"]);
    expect(nodeAt(board, { x: 30, y: 30 })).toBe("a");
    expect(nodeAt(board, { x: 300, y: 30 })).toBe("g");
    expect(nodeAt(board, { x: 900, y: 900 })).toBeNull();
    expect(nearestSide({ x: 0, y: 0, w: 100, h: 100 }, { x: 95, y: 50 })).toBe("right");
  });

  test("a text node is a note, a shape or bare text by its style attributes", () => {
    const text = (styleAttributes?: Record<string, string>) => ({ id: "t", type: "text", styleAttributes });
    expect([shapeOf(text()), isShape(text()), isBareText(text())]).toEqual(["rectangle", false, false]);
    expect([shapeOf(text({ shape: "circle" })), isShape(text({ shape: "circle" }))]).toEqual(["circle", true]);
    expect(isShape(text({ textAlign: "center" }))).toBe(true);
    expect(shapeOf(text({ shape: "pill" }))).toBe("rectangle");
    expect(isBareText(text({ border: "invisible" }))).toBe(true);
  });

  test("a link card shows its host and the rest of its path", () => {
    expect(linkParts("https://jsoncanvas.org/spec/1.0/")).toEqual({ host: "jsoncanvas.org", rest: "/spec/1.0/" });
    expect(linkParts("https://example.com/")).toEqual({ host: "example.com", rest: "" });
    expect(linkParts("not a url")).toEqual({ host: "not a url", rest: "" });
  });
});

describe("the list", () => {
  test("git's list keeps the canvases, and each repository is a group named after its main checkout", () => {
    expect(parseFileList("a.canvas\0docs/b.canvas\0README.md\0")).toEqual(["a.canvas", "docs/b.canvas"]);
    expect(repoLabel("/r/nuoh", "/r/nuoh")).toBe("nuoh · repository");
    expect(repoLabel("/w/feat-x", "/r/nuoh")).toBe("nuoh · feat-x");
    const boards = boardsOf([{ root: "/r/nuoh", main: "/r/nuoh", label: "nuoh · repository", files: ["z.canvas", ".nuoh/canvas/a.canvas", "z.canvas"] }]);
    expect(boards.map((board: { relative: string }) => board.relative)).toEqual([".nuoh/canvas/a.canvas", "z.canvas"]);
    expect(boards[0]).toMatchObject({ file: "/r/nuoh/.nuoh/canvas/a.canvas", name: "a", group: "nuoh · repository" });
  });

  test("a canvas opened from elsewhere joins the list as recent, last", () => {
    const boards = withRecent(boardsOf([{ root: "/r", main: "/r", label: "r · repository", files: ["a.canvas"] }]), ["/r/docs/x.canvas", "/r/a.canvas", "/r/notes.md"]);
    expect(boards.map((board: { file: string }) => board.file)).toEqual(["/r/a.canvas", "/r/docs/x.canvas"]);
    expect(listGroups(boards).map((group: { label: string; items: unknown[] }) => [group.label, group.items.length])).toEqual([
      ["r · repository", 1],
      ["recent", 1],
    ]);
  });

  test("a new canvas goes in .nuoh/canvas under a name made from what was typed, never over another", () => {
    expect(slug("  Auth flow: v2! ")).toBe("auth-flow-v2");
    expect(slug("")).toBe("canvas");
    expect(newBoardFile("/r", "Auth flow", new Set())).toBe("/r/.nuoh/canvas/auth-flow.canvas");
    expect(newBoardFile("/r", "Auth flow", new Set(["/r/.nuoh/canvas/auth-flow.canvas"]))).toBe("/r/.nuoh/canvas/auth-flow-2.canvas");
  });

  test("All canvases is tall enough for each repository's head, a row with its path per board up to eight rows, the divider and New canvas", () => {
    const row = 6 + 13 * 1.62 + 2 + 11.5 * 1.62 + 6;
    const fixed = 6 + 2 + 9 + 2 + row + 6;
    for (const [boards, heads] of [[1, 1], [2, 1], [3, 2], [5, 3]]) expect(listHeight(boards, heads)).toBeGreaterThanOrEqual(fixed + heads * 23 + boards * (row + 1));
    expect(listHeight(20, 3)).toBe(listHeight(30, 4));
    expect(listHeight(20, 3)).toBeGreaterThanOrEqual(fixed + 8 * 56);
  });

  test("New canvas is tall enough for its title, the name, the repositories up to six and the buttons", () => {
    const head = 14 + 13 * 1.62 + 8 + 30 + 8 + 22 + 8;
    const foot = 8 + 8 + 22 + 14;
    for (const repos of [1, 3, 6]) expect(newPopupHeight(repos)).toBeGreaterThanOrEqual(head + repos * 31 + foot);
    expect(newPopupHeight(9)).toBe(newPopupHeight(6));
  });
});

describe("editing a board", () => {
  const BOARD = {
    nodes: [
      { id: "g", type: "group", label: "Frame", x: 0, y: 0, width: 500, height: 300 },
      { id: "a", type: "text", text: "A", x: 20, y: 20, width: 100, height: 50, color: "1" },
      { id: "6f0ad84f44ce9c17", type: "text", text: "B", x: 600, y: 20, width: 100, height: 50, styleAttributes: { textAlign: "center", border: "dashed" } },
    ],
    edges: [{ id: "e1", fromNode: "a", toNode: "6f0ad84f44ce9c17", label: "calls" }],
  };

  test("new nodes get short ids and the keys in the format's usual order; a frame goes under everything", () => {
    expect(nextId(BOARD, "n")).toBe("n1");
    const note = addNode(BOARD, "circle", { x: 101, y: 3, w: 10, h: 300 });
    expect(note.board.nodes.at(-1)).toEqual({ id: "n1", type: "text", text: "", styleAttributes: { shape: "circle" }, x: 104, y: 0, width: 40, height: 304 });
    expect(Object.keys(note.board.nodes.at(-1))).toEqual(["id", "type", "text", "styleAttributes", "x", "y", "width", "height"]);
    const frame = addNode(note.board, "group", { x: 0, y: 0, w: 200, h: 200 });
    expect(frame.board.nodes[0]).toEqual({ id: "n2", type: "group", label: "Frame", x: 0, y: 0, width: 200, height: 200 });
    expect(addNode(BOARD, "link", { x: 0, y: 0, w: 320, h: 72 }, { url: "https://x" }).board.nodes.at(-1)).toMatchObject({ type: "link", url: "https://x" });
  });

  test("a shape keeps the other style attributes, and a color of null takes the key away", () => {
    const round = setShape(BOARD, "6f0ad84f44ce9c17", "circle");
    expect(round.nodes[2].styleAttributes).toEqual({ textAlign: "center", border: "dashed", shape: "circle" });
    expect(setShape(round, "6f0ad84f44ce9c17", "rectangle").nodes[2].styleAttributes).toEqual({ textAlign: "center", border: "dashed" });
    expect(setShape({ nodes: [{ id: "t", type: "text", styleAttributes: { border: "invisible" } }], edges: [] }, "t", "diamond").nodes[0].styleAttributes).toEqual({ shape: "diamond" });
    const plain = setColor(BOARD, ["a"], ["e1"], null);
    expect("color" in plain.nodes[1]).toBe(false);
    expect(setColor(BOARD, [], ["e1"], "5").edges[0].color).toBe("5");
    expect("label" in setEdge(BOARD, "e1", { label: "" }).edges[0]).toBe(false);
  });

  test("moving snaps to 8px unless a guide lined it up, and resizing never goes below 40 by 24", () => {
    expect(moveNodes(BOARD, { a: { x: 13, y: 21.4 } }).nodes[1]).toMatchObject({ x: 16, y: 24 });
    expect(moveNodes(BOARD, { a: { x: 13, y: 21.4 } }, { x: true }).nodes[1]).toMatchObject({ x: 13, y: 24 });
    expect(resizedBox({ x: 0, y: 0, w: 100, h: 50 }, "bottom-right", -500, 10)).toEqual({ x: 0, y: 0, w: 40, h: 60 });
    expect(resizedBox({ x: 0, y: 0, w: 100, h: 50 }, "top-left", 30, -10)).toEqual({ x: 30, y: -10, w: 70, h: 60 });
  });

  test("deleting a node takes its edges; duplicating copies the nodes and the edges between them", () => {
    expect(removeItems(BOARD, ["a"])).toMatchObject({ nodes: [{ id: "g" }, { id: "6f0ad84f44ce9c17" }], edges: [] });
    expect(removeItems(BOARD, [], ["e1"]).edges).toEqual([]);
    expect(removeItems(BOARD, ["nope"])).toBe(BOARD);
    const made = duplicateItems(BOARD, ["a", "6f0ad84f44ce9c17"]);
    expect(made.ids).toEqual(["n1", "n2"]);
    expect(made.board.nodes.at(-2)).toMatchObject({ id: "n1", x: 52, y: 52, color: "1" });
    expect(made.board.edges.at(-1)).toEqual({ id: "e2", fromNode: "n1", toNode: "n2", label: "calls" });
  });

  test("an edge names its sides and ends in an arrow; a card never connects to itself", () => {
    expect(connect(BOARD, "a", "right", "6f0ad84f44ce9c17", "left").board.edges.at(-1)).toEqual({ id: "e2", fromNode: "a", fromSide: "right", toNode: "6f0ad84f44ce9c17", toSide: "left", toEnd: "arrow" });
    expect(connect(BOARD, "a", "right", "a", "left")).toMatchObject({ id: null, problem: "A node cannot connect to itself", board: BOARD });
  });

  test("a dragged frame takes what is inside it, and the marquee takes a frame only when it holds all of it", () => {
    expect(dragSet(BOARD, ["g"])).toEqual(["g", "a"]);
    expect(marqueeIds(BOARD, { x: 10, y: 10, w: 50, h: 50 })).toEqual(["a"]);
    expect(marqueeIds(BOARD, { x: -10, y: -10, w: 800, h: 400 })).toEqual(["g", "a", "6f0ad84f44ce9c17"]);
  });
});

describe("asking an agent", () => {
  const BOARD = {
    nodes: [
      { id: "n3", type: "text", text: "## Auth\nChecks the token", x: 0, y: 0, width: 1, height: 1 },
      { id: "n5", type: "text", text: 'The "Sessions" store, which keeps every session the app has ever opened', x: 0, y: 0, width: 1, height: 1 },
      { id: "f", type: "file", file: "docs/plan.md", x: 0, y: 0, width: 1, height: 1 },
      { id: "g", type: "group", x: 0, y: 0, width: 1, height: 1 },
    ],
    edges: [
      { id: "e2", fromNode: "n3", toNode: "n5", label: "calls" },
      { id: "e4", fromNode: "n5", toNode: "f" },
    ],
  };

  test("the agent popup is tall enough for its head, a row with a second line per agent up to six, the divider and New Claude", () => {
    const row = 6 + 13 * 1.62 + 2 + 11.5 * 1.62 + 6;
    const fixed = 6 + 22 + 2 + 2 + 9 + 2 + row + 6;
    for (const agents of [1, 2, 6]) expect(askHeight(agents)).toBeGreaterThanOrEqual(fixed + agents * (row + 1));
    expect(askHeight(0)).toBe(askHeight(1));
    expect(askHeight(9)).toBe(askHeight(6));
  });

  test("the question names the board and each element by its id and the start of its text, ready for the person to finish", () => {
    expect(askMessage(".nuoh/canvas/auth.canvas", BOARD, ["n3", "n5"], ["e2"])).toBe(`About .nuoh/canvas/auth.canvas: n3 "Auth", n5 "The 'Sessions' store, which keeps every…" (arrow e2 "calls"). `);
    expect(askMessage("a.canvas", BOARD, ["f", "g"], [])).toBe('About a.canvas: f "plan.md", g. ');
    expect(askMessage("a.canvas", BOARD, [], ["e4"])).toBe("About a.canvas: arrow e4 from n5 to f. ");
  });

  test("the agents offered are those whose terminal is in a checkout of the board's repository", () => {
    const agents = [{ pane: "p1" }, { pane: "p2" }, { pane: "p3" }];
    const panes = [{ pane: "p1", cwd: "/r/nuoh" }, { pane: "p2", cwd: "/w/feat" }, { pane: "p3", cwd: "/other" }];
    const folders = { "/r/nuoh": { root: "/r/nuoh", main: "/r/nuoh" }, "/w/feat": { root: "/w/feat", main: "/r/nuoh" }, "/other": null };
    expect(repoAgents(agents, panes, folders, "/r/nuoh")).toEqual([{ pane: "p1" }, { pane: "p2" }]);
  });
});

describe("a board as a picture", () => {
  const T = { surface: "#1c1c1c", foreground: "#e8e8e8", muted: "#9a9a9a", ansi2: "#98c379", ansi6: "#56b6c2" };
  const look = (color: string | null) => (color === "4" ? { color: T.ansi2, fill: `${T.ansi2}1F`, line: `${T.ansi2}99` } : color === "5" ? { color: T.ansi6, fill: `${T.ansi6}1F`, line: `${T.ansi6}99` } : null);
  const PICTURE = {
    nodes: [
      { id: "g", type: "group", label: "Login", x: -40, y: -60, width: 760, height: 360 },
      { id: "a", type: "text", text: "# Auth\nChecks the **token** & <refreshes> it", x: 0, y: 0, width: 260, height: 140, color: "4" },
      { id: "b", type: "text", text: "Sessions", x: 420, y: 20, width: 200, height: 100, styleAttributes: { shape: "circle" } },
      { id: "d", type: "text", text: "Decide", x: 420, y: 160, width: 200, height: 120, styleAttributes: { shape: "diamond" } },
      { id: "f", type: "file", file: "docs/README.md", x: 0, y: 400, width: 300, height: 70 },
      { id: "p", type: "file", file: "shot.png", x: 400, y: 400, width: 320, height: 160 },
      { id: "l", type: "link", url: "https://jsoncanvas.org/spec/1.0/", x: 0, y: 520, width: 300, height: 70 },
    ],
    edges: [
      { id: "e1", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left", label: "calls" },
      { id: "e2", fromNode: "b", toNode: "d", color: "5", fromEnd: "arrow" },
    ],
  };

  test("its frame is the board's box and a margin, and the PNG is drawn at twice the size up to 8000px a side", () => {
    const svg = boardSvg(PICTURE, { colors: T, look, scale: 2 })!;
    const m = EXPORT_MARGIN;
    expect(svg).toStartWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${(760 + 2 * m) * 2}" height="${(650 + 2 * m) * 2}" viewBox="${-40 - m} ${-60 - m} ${760 + 2 * m} ${650 + 2 * m}" font-family="Geist, -apple-system, Helvetica, sans-serif">`);
    expect(svg).toEndWith("</svg>\n");
    expect(boardSvg({ nodes: [], edges: [] }, { colors: T, look })).toBeNull();
    expect(pngScale(PICTURE)).toBe(2);
    expect(pngScale({ nodes: [{ id: "w", type: "text", x: 0, y: 0, width: 9920, height: 100 }], edges: [] })).toBe(0.8);
    expect(boardSvg(PICTURE, { colors: T, look, font: "JetBrains Mono" })).toContain(`font-family="'JetBrains Mono', -apple-system, Helvetica, sans-serif"`);
  });

  test("it draws the frame under the arrows and the cards over them, each in the theme's colors with no color a system renderer can't read", () => {
    const svg = boardSvg(PICTURE, { colors: T, look })!;
    expect(svg).not.toMatch(/#[0-9a-fA-F]{8}\b/);
    expect(svg).toContain(`<rect x="-40" y="-60" width="760" height="360" rx="14" fill="#e8e8e8" fill-opacity="0.039" stroke="#e8e8e8" stroke-opacity="0.102" stroke-width="1"/>`);
    expect(svg).toContain(`<rect x="0" y="0" width="260" height="140" rx="8" fill="#98c379" fill-opacity="0.122" stroke="#98c379" stroke-opacity="0.6" stroke-width="1"/>`);
    expect(svg).toContain(`<ellipse cx="520" cy="70" rx="100" ry="50"`);
    expect(svg).toContain(`<polygon points="520,160 620,220 520,280 420,220"`);
    const at = (text: string) => svg.indexOf(text);
    expect(at("Login")).toBeLessThan(at("<path"));
    expect(at("<path")).toBeLessThan(at(">Auth<"));
    expect(at(">Auth<")).toBeLessThan(at(">calls<"));
    expect(svg).toContain(`font-weight="600"`);
    expect(svg).toContain(">Checks the token &amp; &lt;refreshes&gt;</text>");
    expect(svg).toContain(`<text x="12" y="71.05" font-size="13" fill="#e8e8e8" xml:space="preserve">it</text>`);
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg.match(/fill="#56b6c2"\/>/g)).toHaveLength(2);
    expect(svg).toContain(">README.md<");
    expect(svg).toContain(">docs<");
    expect(svg).toContain(">jsoncanvas.org<");
    expect(svg).toContain(">/spec/1.0/<");
    expect(svg).toContain(">shot.png<");
  });

  test("an image file node carries its picture inside the file, cut to the card", () => {
    const svg = boardSvg(PICTURE, { colors: T, look, images: { p: "data:image/png;base64,AAAA" } })!;
    expect(svg).toMatch(/<image x="401" y="401" width="318" height="158" preserveAspectRatio="xMidYMid meet" clip-path="url\(#c\d+\)" href="data:image\/png;base64,AAAA"\/>/);
    expect(svg).not.toContain(">shot.png<");
  });

  test("Markdown becomes lines: headings bold and larger, list items with a bullet, inline marks and fences gone", () => {
    expect(markdownLines("# Title\n## Sub\n- **one** and `two`\n- [x] done\n> quoted [link](https://x.y)\n```js\nconst a = 1;\n```\n\n")).toEqual([
      { text: "Title", size: 20, line: 26, weight: 600 },
      { text: "Sub", size: 17, line: 23, weight: 600 },
      { text: "• one and two", size: 13, line: 19, weight: 400 },
      { text: "• done", size: 13, line: 19, weight: 400 },
      { text: "quoted link", size: 13, line: 19, weight: 400 },
      { text: "const a = 1;", size: 13, line: 19, weight: 400 },
    ]);
    expect(wrapText("Checks the token and refreshes it", 100, 13)).toEqual(["Checks the", "token and", "refreshes it"]);
    expect(wrapText("abcdefghijklmnopqrstuvwxyz", 50, 10)).toEqual(["abcdefgh", "ijklmnop", "qrstuvwx", "yz"]);
  });

  test("the export goes beside the board, named after it, and an image node's file is read from the repository's root", () => {
    expect(exportTarget("/r/.nuoh/canvas/auth-flow.canvas", "png")).toBe("/r/.nuoh/canvas/auth-flow.png");
    expect(absoluteFile("/r", ".nuoh/canvas/a.png")).toBe("/r/.nuoh/canvas/a.png");
    expect(absoluteFile("/r", "/tmp/a.png")).toBe("/tmp/a.png");
    expect([isImageFile("a.PNG"), isImageFile("a.jpeg"), isImageFile("a.webp"), isImageFile("a.svg"), isImageFile("a.md")]).toEqual([true, true, true, false, false]);
    expect([imageMime("a.jpg"), imageMime("a.gif"), imageMime("a.txt")]).toEqual(["image/jpeg", "image/gif", null]);
  });
});

describe("a pasted image", () => {
  test("is named by the start of its content's hash", () => {
    const hash = "7cb6f9462d80d9e82ee32d8939874242eede95b4d64d63cc460d1db17d7a59b3";
    expect(parseShasum(`${hash}  /tmp/paste-1.png\n`)).toBe(hash);
    expect(parseShasum("shasum: /tmp/x: No such file or directory")).toBeNull();
    expect(pictureName(hash, "/tmp/paste-1.png")).toBe("7cb6f9462d80d9e8.png");
  });

  test("takes its size in points, so a Retina screenshot shows at the size it was taken", () => {
    expect(imageSize("/tmp/a.png\n  pixelWidth: 1600\n  pixelHeight: 800\n  dpiWidth: 144.000\n  dpiHeight: 144.000\n")).toEqual({ w: 800, h: 400 });
    expect(imageSize("/tmp/a.png\n  pixelWidth: 300\n  pixelHeight: 200\n  dpiWidth: 72.000\n  dpiHeight: 72.000\n")).toEqual({ w: 300, h: 200 });
    expect(imageSize("")).toBeNull();
  });

  test("sits centred where it is pasted, no larger than 640 by 480, keeping its shape", () => {
    expect(pastedBox({ w: 300, h: 200 }, { x: 100, y: 100 })).toEqual({ x: -50, y: 0, w: 300, h: 200 });
    expect(pastedBox({ w: 1600, h: 800 }, { x: 0, y: 0 })).toEqual({ x: -320, y: -160, w: 640, h: 320 });
    expect(pastedBox({ w: 400, h: 1200 }, { x: 0, y: 0 })).toEqual({ x: -80, y: -240, w: 160, h: 480 });
    expect(pastedBox(null, { x: 0, y: 0 })).toEqual({ x: -160, y: -100, w: 320, h: 200 });
  });
});
