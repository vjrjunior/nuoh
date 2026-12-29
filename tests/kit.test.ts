import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { byKey, click, type Node, own, svgs, texts, walk } from "./app-mocks";

const { ICONS, agentAvatar, agentRow, folderBand, railTile, spaceRow, worktreeRow, AGENT_ROW, SPACE_ROW, WORKTREE_ROW, FOLDER_BAND, RAIL_TILE, divider, popover, trustNotice, runWorktree, historyStrip, refMenu, refMenuHeight, REF_MENU, templateChip, addNodeMenu, agentPicker, avatar, branchRow, nodeCheck, nodeHead, nodeSegment, nodeToggle, spacePicker, triggerLine, NODE_ICON, button, canvasBar, edgeBadge, edgeLook, EDGE, minimap, nodeButton, nodeField, nodeResult, nodeShell, nodeToolbar, port, PORT, refusal, runPill, zoomBar, cardHeader, cardLink, checkRow, chip, columnHead, detailLine, emptyState, flightRow, iconButton, iconPath, input, laneRow, lastClick, logLine, menuItem, meta, needRow, nextStep, paneTile, pill, prRow, profile, programIcon, releaseCard, segment, segmentGroup, statCard, statusChip, stepCard, stepNode, tag, taskCard, taskRow, timelineStep, toneColor, viewCard, viewTile } = await import("../kit/kit.js");

const repo = join(import.meta.dir, "..");
const t = new Proxy({}, { get: (_x, p) => (typeof p === "string" ? `t.${p}` : undefined) }) as any;

const calls = (node: Node, name: string) => walk(node).flatMap((n) => own(n, name));

test("every icon name has a file and every file is named", () => {
  const files = readdirSync(join(repo, "kit/icons")).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4)).sort();
  expect(files).toEqual([...ICONS]);
});

test("every icon is a 24 px currentColor svg", () => {
  for (const name of ICONS) {
    const source = readFileSync(join(repo, "kit/icons", `${name}.svg`), "utf8");
    expect(source).toContain('viewBox="0 0 24 24"');
    expect(source).toContain("currentColor");
    expect(source).not.toContain("<title>");
  }
});

test("iconPath points into the kit mod", () => expect(iconPath("eye")).toBe("mods/kit/icons/eye.svg"));

test("each file and folder gets its type's icon from the kit's file icons", async () => {
  const { fileIcon } = await import("../kit/file-icons.js");
  expect(fileIcon("src/a.ts")).toBe("mods/kit/file-icons/typescript.svg");
  expect(fileIcon("README.md")).toBe("mods/kit/file-icons/readme.svg");
  expect(fileIcon("notes.unknownext")).toBe("mods/kit/file-icons/file.svg");
  expect(fileIcon("src", { dir: true })).toBe("mods/kit/file-icons/folder-src.svg");
  expect(fileIcon("src", { dir: true, open: true })).toBe("mods/kit/file-icons/folder-src-open.svg");
  expect(fileIcon("Cargo.toml", { light: true })).toBe("mods/kit/file-icons/toml_light.svg");
});

test("a done step is a filled node with a heavy check", () => {
  const node = stepNode("done", t);
  expect(calls(node, "bg")).toContainEqual(["t.done"]);
  expect(svgs(node)).toEqual(["mods/kit/icons/check-heavy.svg"]);
});

test("the current step is an accent ring with a dot drawn in the ring's own box, so it stays centered at any zoom", () => {
  const node = stepNode("current", t);
  expect(own(node, "border")).toEqual([]);
  expect(node.kids).toHaveLength(2);
  const [ring, dot] = node.kids;
  expect(own(ring, "border_color")).toContainEqual(["t.accent"]);
  expect(svgs(dot)).toEqual(["mods/kit/icons/center-dot.svg"]);
  expect(own(dot, "text_color")).toEqual([["t.accent"]]);
  for (const layer of [ring, dot]) expect([own(layer, "absolute"), own(layer, "left"), own(layer, "top"), own(layer, "size")]).toEqual([[[]], [[0]], [[0]], [[18]]]);
});

test("a bad step is a blocked ring with an exclamation", () => {
  const node = stepNode("bad", t);
  expect(own(node, "border_color")).toContainEqual(["t.blocked"]);
  expect(svgs(node)).toEqual(["mods/kit/icons/exclamation.svg"]);
});

test("a todo step is an empty input ring", () => {
  const node = stepNode("todo", t);
  expect(own(node, "border_color")).toContainEqual(["t.input"]);
  expect(node.kids).toHaveLength(0);
});

test("an icon button has its tooltip, and its color on the button so the icon follows its hover", () => {
  const node = iconButton("b", { icon: "github", tooltip: "GitHub", color: "t.accent", onClick() {} }, t);
  expect(calls(node, "tooltip")).toContainEqual(["GitHub"]);
  expect(svgs(node)).toEqual(["mods/kit/icons/github.svg"]);
  expect(own(node, "text_color")).toEqual([["t.accent"]]);
  expect(own(node.kids[0] as Node, "text_color")).toEqual([]);
});

test("an icon button is a 28 px ghost by default, 22 or 18 px smaller, and 34 px bordered on the surface", () => {
  const ghost = iconButton("g", { icon: "x", onClick() {} }, t);
  expect(own(ghost, "size")).toEqual([[28]]);
  expect(own(ghost, "rounded")).toEqual([[7]]);
  expect(own(ghost, "bg")).toEqual([]);
  expect(own(ghost.kids[0] as Node, "size")).toEqual([[14]]);
  expect(own(iconButton("s", { icon: "x", size: "sm", onClick() {} }, t), "size")).toEqual([[22]]);
  expect(own(iconButton("x", { icon: "x", size: "xs", onClick() {} }, t), "size")).toEqual([[18]]);
  const bordered = iconButton("b", { icon: "x", variant: "bordered", onClick() {} }, t);
  expect(own(bordered, "size")).toEqual([[34]]);
  expect(own(bordered, "rounded")).toEqual([[10]]);
  expect(own(bordered, "bg")).toEqual([["t.surface"]]);
  expect(own(bordered, "border_color")).toEqual([["t.foreground12"]]);
  expect(own(iconButton("on", { icon: "x", selected: true, onClick() {} }, t), "bg")).toEqual([["t.foreground14"]]);
});

test("a button's variant sets its fill, line, text and icon", () => {
  const look = (variant: string) => {
    const node = button("b", { label: "Go", icon: "play", variant, onClick() {} }, t);
    return { bg: own(node, "bg"), border: own(node, "border_color"), text: own(node, "text_color"), icon: own(node.kids[0] as Node, "text_color") };
  };
  expect(look("primary")).toEqual({ bg: [["t.solid"]], border: [], text: [["t.solid_foreground"]], icon: [["t.solid_foreground"]] });
  expect(look("secondary")).toEqual({ bg: [["t.foreground0D"]], border: [["t.foreground14"]], text: [["t.foreground"]], icon: [["t.muted"]] });
  expect(look("tinted")).toEqual({ bg: [["t.accent1F"]], border: [], text: [["t.accent"]], icon: [["t.accent"]] });
  expect(look("ghost")).toEqual({ bg: [], border: [], text: [["t.muted"]], icon: [["t.unknown"]] });
  expect(look("danger")).toEqual({ bg: [["t.blocked1F"]], border: [], text: [["t.blocked"]], icon: [["t.blocked"]] });
  expect(own(button("b", { label: "Go", onClick() {} }, t), "bg")).toEqual([["t.foreground0D"]]);
});

test("a disabled button fades and still reports its click", () => {
  let clicks = 0;
  const node = button("d", { label: "Next", variant: "primary", disabled: true, onClick: () => clicks++ }, t);
  expect(own(node, "opacity")).toEqual([[0.4]]);
  click(node);
  expect(clicks).toBe(1);
});

test("a loading button spins the loader in place of its icon", () => {
  const node = button("l", { label: "Working…", icon: "play", loading: true, onClick() {} }, t);
  expect(svgs(node)).toEqual(["mods/kit/icons/loader-circle.svg"]);
  expect(own(node.kids[0] as Node, "spin")).toEqual([[900]]);
});

test("a chip is a light fill of its tone, 18 px small and 24 px with a dot at md", () => {
  const sm = chip("passed", { tone: "done" }, t);
  expect(sm.texts).toEqual(["passed"]);
  expect(own(sm, "h")).toEqual([[18]]);
  expect(own(sm, "bg")).toEqual([["t.done1A"]]);
  expect(own(sm, "text_color")).toEqual([["t.done"]]);
  expect(sm.kids).toHaveLength(0);
  const neutral = chip("pending", {}, t);
  expect(own(neutral, "bg")).toEqual([["t.foreground0F"]]);
  expect(own(neutral, "text_color")).toEqual([["t.muted"]]);
  const md = chip("Working", { tone: "working", size: "md" }, t);
  expect(own(md, "h")).toEqual([[24]]);
  expect(own(md, "rounded")).toEqual([[7]]);
  expect(own(md.kids[0] as Node, "bg")).toEqual([["t.working"]]);
});

test("a button's icon takes iconColor while the label keeps the text color", () => {
  const node = button("b", { label: "Passed", icon: "check", iconColor: "t.done", onClick() {} }, t);
  const iconNode = node.kids.find((k) => k.calls.some(([c]) => c === "svg")) as Node;
  expect(own(iconNode, "text_color")).toEqual([["t.done"]]);
  expect(own(node, "text_color")).toEqual([["t.foreground"]]);
});

test("an avatar is its name's first letter, bold, on its fill", () => {
  const node = avatar("nuoh", { fill: "#22a99a", letter: "#ffffff" }, { size: 28, radius: 8 });
  expect(own(node, "size")).toEqual([[28]]);
  expect(own(node, "rounded")).toEqual([[8]]);
  expect(own(node, "bg")).toEqual([["#22a99a"]]);
  expect(own(node, "text_color")).toEqual([["#ffffff"]]);
  expect(node.texts).toEqual(["N"]);
});

test("an avatar without a name shows a question mark, 22 px with 6 px corners", () => {
  const node = avatar("", { fill: "t.dim", letter: "t.foreground" });
  expect(own(node, "size")).toEqual([[22]]);
  expect(own(node, "rounded")).toEqual([[6]]);
  expect(node.texts).toEqual(["?"]);
});

test("kit.js has no hex color", () => {
  const source = readFileSync(join(repo, "kit/kit.js"), "utf8");
  expect([...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]).sort()).toEqual([]);
});

const ADOPTERS = [
  "kit/kit.js",
  "mods/kit/main.js",
  "mods/spaces-tree/main.js",
  "mods/agent-list/main.js",
  "mods/markdown/main.js",
  "mods/markdown/picker.js",
  "mods/files/main.js",
  "mods/files/menu.js",
  "mods/changes/main.js",
  "mods/changes/pull-checks.js",
  "mods/changes/diff-view.js",
  "mods/changes/agent-menu.js",
  "mods/usage/main.js",
  "mods/navigation/main.js",
  "mods/go-to/main.js",
  "mods/move-tab/main.js",
  "mods/ports/main.js",
  "tools/test-panel/main.js",
];

for (const file of ADOPTERS) {
  test(`${file} draws no glyphs`, () => {
    const source = readFileSync(join(repo, file), "utf8");
    expect(source).not.toMatch(/[\u2713\u25cf\u25cb\u2197\u25b8\u25be\u21bb\u2190\u2715\u25a0\u25a1]/);
    expect(source).not.toMatch(/["'`]!["'`]/);
  });
}

test("a button's size sets its height, sides, corners, text and icon", () => {
  const dims = (size: string) => {
    const node = button("b", { label: "Go", icon: "play", size, onClick() {} }, t);
    return [own(node, "h")[0][0], own(node, "px")[0][0], own(node, "rounded")[0][0], own(node, "text_size")[0][0], own(node.kids[0] as Node, "size")[0][0]];
  };
  expect(dims("sm")).toEqual([22, 8, 6, 11.5, 10]);
  expect(dims("md")).toEqual([28, 10, 8, 12, 12]);
  expect(dims("lg")).toEqual([34, 12, 10, 12.5, 13]);
});

test("toneColor maps the accent tone to the accent color", () => {
  expect(toneColor("accent", t)).toBe("t.accent");
});

test("toneColor maps a tone to its theme color", () => {
  expect(toneColor("blocked", t)).toBe("t.blocked");
  expect(toneColor("working", t)).toBe("t.working");
  expect(toneColor("done", t)).toBe("t.done");
  expect(toneColor("idle", t)).toBe("t.unknown");
  expect(toneColor(undefined, t)).toBe("t.unknown");
});

test("an icon button runs onPress on its press, before it stops the press", () => {
  const order: string[] = [];
  const press = (node: Node) => {
    for (const handler of node.handlers["down:left"] ?? []) handler({}, { stop_propagation: () => order.push("stop") });
  };
  press(iconButton("s", { icon: "x", stop: true, onPress: () => order.push("press"), onClick() {} }, t));
  expect(order).toEqual(["press", "stop"]);
  order.length = 0;
  press(iconButton("p", { icon: "x", onPress: () => order.push("press"), onClick() {} }, t));
  expect(order).toEqual(["press"]);
  order.length = 0;
  press(iconButton("o", { icon: "x", stop: true, onClick() {} }, t));
  expect(order).toEqual(["stop"]);
  expect(iconButton("n", { icon: "x", onClick() {} }, t).handlers["down:left"]).toBeUndefined();
});

test("an icon button without a tooltip makes no tooltip call", () => {
  const node = iconButton("i", { icon: "x", onClick() {} }, t);
  expect(own(node, "tooltip")).toEqual([]);
  expect(own(iconButton("i", { icon: "x", tooltip: "Close", onClick() {} }, t), "tooltip")).toEqual([["Close"]]);
});

test("a button without a label adds no text child", () => {
  const node = button("b", { icon: "plus", onClick() {} }, t);
  expect(node.texts).toEqual([]);
  expect(svgs(node)).toEqual(["mods/kit/icons/plus.svg"]);
});

test("a menu item has its icon, label and detail, and runs its click", () => {
  let clicks = 0;
  const node = menuItem("r", { icon: "columns-2", label: "Split right", detail: "cmd-d", onClick: () => clicks++ }, t);
  expect(svgs(node)).toEqual(["mods/kit/icons/columns-2.svg"]);
  expect(texts(node)).toEqual(["Split right", "cmd-d"]);
  expect(own(node, "min_h")).toEqual([[30]]);
  expect(own(node, "rounded")).toEqual([[7]]);
  expect(own(node, "bg")).toEqual([]);
  click(node);
  expect(clicks).toBe(1);
});

test("a menu item shows the keyboard's choice as a light fill and a chosen one with an accent check", () => {
  expect(own(menuItem("s", { icon: "x", label: "Here", selected: true, onClick() {} }, t), "bg")).toEqual([["t.foreground0D"]]);
  const checked = menuItem("c", { dot: "t.ansi4", label: "Clients", check: true, onClick() {} }, t);
  expect(svgs(checked)).toEqual(["mods/kit/icons/check.svg"]);
  expect(calls(checked, "text_color")).toContainEqual(["t.accent"]);
  expect(calls(checked, "bg")).toContainEqual(["t.ansi4"]);
});

test("a danger menu item is blocked, icon and label", () => {
  const node = menuItem("d", { icon: "x", label: "Delete", danger: true, onClick() {} }, t);
  expect(own(node, "text_color")).toContainEqual(["t.blocked"]);
  expect(calls(node, "text_color").filter(([color]) => color === "t.muted")).toEqual([]);
});

test("a disabled menu item is dim, says why on its line, and takes no click or hover", () => {
  let clicks = 0;
  const node = menuItem("f", { icon: "git-fork", label: "Fork into new tab", description: "Send it a message first", selected: true, disabled: true, onClick: () => clicks++ }, t);
  expect(own(node, "text_color")).toEqual([["t.dim"]]);
  expect(calls(node, "text_color").filter(([color]) => color === "t.muted")).toEqual([]);
  expect(texts(node)).toEqual(["Fork into new tab", "Send it a message first"]);
  expect(own(node, "hover")).toEqual([]);
  expect(own(node, "bg")).toEqual([]);
  click(node);
  expect(clicks).toBe(0);
});

test("a menu item can show a picture in its own colors in place of its icon", () => {
  const node = menuItem("p", { image: "mods/kit/file-icons/readme.svg", icon: "file-text", label: "README.md", onClick() {} }, t);
  expect(walk(node).flatMap((one) => one.calls.filter(([name]) => name === "image").map(([, args]) => args[0]))).toEqual(["mods/kit/file-icons/readme.svg"]);
  expect(svgs(node)).toEqual([]);
});

test("a menu item can show a program's icon, tinted or in its own colors", () => {
  const tinted = menuItem("c", { program: { icon: "icons/codex.svg", tint: true, tile: "t.ansi4" }, icon: "bot", label: "Codex", onClick() {} }, t);
  expect(svgs(tinted)).toEqual(["icons/codex.svg"]);
  const colored = menuItem("cl", { program: { icon: "icons/claude.svg", tint: false }, icon: "bot", label: "Claude", onClick() {} }, t);
  expect(walk(colored).flatMap((one) => one.calls.filter(([name]) => name === "image").map(([, args]) => args[0]))).toEqual(["icons/claude.svg"]);
  expect(svgs(colored)).toEqual([]);
  expect(svgs(menuItem("n", { program: { icon: null }, icon: "bot", label: "Agent", onClick() {} }, t))).toEqual(["mods/kit/icons/bot.svg"]);
});

test("a menu item can put a line under its label", () => {
  const node = menuItem("w", { label: "Work", description: "the team's flow", onClick() {} }, t);
  expect(texts(node)).toEqual(["Work", "the team's flow"]);
});

test("a status chip says what an agent's state asks of the person, on a light fill of its color", () => {
  const cases = [
    ["blocked", "Needs you", "t.blocked1F"],
    ["working", "Working", "t.working1F"],
    ["done", "Done", "t.done1A"],
  ];
  for (const [status, text, fill] of cases) {
    const node = statusChip(status, t) as Node;
    expect(node.texts).toEqual([text]);
    expect(own(node, "bg")).toEqual([[fill]]);
    expect(own(node, "text_color")).toEqual([[`t.${status}`]]);
    expect(own(node, "h")).toEqual([[18]]);
    expect(own(node, "px")).toEqual([[6]]);
    expect(own(node, "rounded")).toEqual([[5]]);
    expect(own(node, "text_size")).toEqual([[11]]);
  }
});

test("an idle or unknown agent gets no status chip", () => {
  expect(statusChip("idle", t)).toBeNull();
  expect(statusChip("unknown", t)).toBeNull();
  expect(statusChip(null, t)).toBeNull();
});

test("a status chip can carry its own words", () => {
  expect((statusChip("blocked", t, { label: "2 need you" }) as Node).texts).toEqual(["2 need you"]);
});

test("a card header is 40 px with its icon, its label and its count, and keeps what it is given on the right", () => {
  const node = cardHeader("head", { icon: "bot", label: "Agents", count: 4 }, t).child("right") as Node;
  expect(node.key).toBe("head");
  expect(own(node, "h")).toEqual([[40]]);
  expect(own(node, "pl")).toEqual([[14]]);
  expect(own(node, "pr")).toEqual([[8]]);
  expect(svgs(node)).toEqual(["mods/kit/icons/bot.svg"]);
  const [glyph, label, count, spacer] = node.kids;
  expect(own(glyph as Node, "text_color")).toEqual([["t.muted"]]);
  expect((label as Node).texts).toEqual(["Agents"]);
  expect(own(label as Node, "text_size")).toEqual([[13]]);
  expect(own(label as Node, "text_color")).toEqual([["t.muted"]]);
  expect((count as Node).texts).toEqual(["4"]);
  expect(own(count as Node, "text_color")).toEqual([["t.dim"]]);
  expect(own(spacer as Node, "flex_1")).toEqual([[]]);
  expect(node.texts).toEqual(["right"]);
});

test("a card header without a count shows none", () => {
  const node = cardHeader("head", { icon: "layers", label: "Spaces" }, t) as Node;
  expect(node.kids.flatMap((kid) => kid.texts)).toEqual(["Spaces"]);
});

test("a view tile is a 28 px rounded square with a 16 px icon in the foreground", () => {
  const node = viewTile("brain", t) as Node;
  expect(own(node, "size")).toEqual([[28]]);
  expect(own(node, "rounded")).toEqual([[8]]);
  expect(own(node, "bg")).toEqual([["t.foreground14"]]);
  expect(own(node, "border_color")).toEqual([["t.foreground1F"]]);
  expect(svgs(node)).toEqual(["mods/kit/icons/brain.svg"]);
  expect(own(node.kids[0] as Node, "size")).toEqual([[16]]);
  expect(own(node.kids[0] as Node, "text_color")).toEqual([["t.foreground"]]);
});

test("a pill is 34 px high on the surface, keeps its press from the window drag and runs its click", () => {
  const order: string[] = [];
  const node = pill("sync", { icon: "rotate-cw", label: "Read 2m ago", tooltip: "Read again", onClick: () => order.push("click") }, t) as Node;
  expect(node.key).toBe("sync");
  expect(own(node, "h")).toEqual([[34]]);
  expect(own(node, "px")).toEqual([[10]]);
  expect(own(node, "w")).toEqual([]);
  expect(own(node, "rounded")).toEqual([[10]]);
  expect(own(node, "bg")).toEqual([["t.surface"]]);
  expect(own(node, "border_color")).toEqual([["t.foreground12"]]);
  expect(own(node, "tooltip")).toEqual([["Read again"]]);
  expect(texts(node)).toEqual(["Read 2m ago"]);
  expect(own(node.kids[0] as Node, "size")).toEqual([[13]]);
  expect(own(node.kids[0] as Node, "text_color")).toEqual([["t.muted"]]);
  node.handlers["down:left"][0]({}, { stop_propagation: () => order.push("stop") });
  click(node);
  expect(order).toEqual(["stop", "click"]);
});

test("a pill without a label is a 34 px square with a 14 px icon", () => {
  const node = pill("gear", { icon: "settings", onClick() {} }, t) as Node;
  expect(own(node, "w")).toEqual([[34]]);
  expect(own(node, "px")).toEqual([]);
  expect(own(node, "tooltip")).toEqual([]);
  expect(node.texts).toEqual([]);
  expect(own(node.kids[0] as Node, "size")).toEqual([[14]]);
});

test("a picker pill has a 14 px icon and a dim chevron after its label", () => {
  const node = pill("machine", { icon: "monitor", label: "This computer", chevron: true, onClick() {} }, t) as Node;
  expect(svgs(node)).toEqual(["mods/kit/icons/monitor.svg", "mods/kit/icons/chevron-down.svg"]);
  expect(own(node.kids[0] as Node, "size")).toEqual([[14]]);
  expect(own(node.kids.at(-1) as Node, "text_color")).toEqual([["t.dim"]]);
});

test("a pill can spin its icon and color it", () => {
  const node = pill("sync", { icon: "rotate-cw", label: "Reading…", spin: true, color: "t.blocked", onClick() {} }, t) as Node;
  expect(own(node.kids[0] as Node, "spin")).toEqual([[900]]);
  expect(own(node.kids[0] as Node, "text_color")).toEqual([["t.blocked"]]);
  expect(own(pill("still", { icon: "rotate-cw", label: "Read", onClick() {} }, t).kids[0] as Node, "spin")).toEqual([]);
});

test("a tag is a 22 px light chip with a gray icon, its label cut to fit, and a chevron when it picks", () => {
  const node = tag("branch", { icon: "git-branch", label: "main", tooltip: "main", maxWidth: 140 }, t) as Node;
  expect(own(node, "h")).toEqual([[22]]);
  expect(own(node, "px")).toEqual([[7]]);
  expect(own(node, "rounded")).toEqual([[6]]);
  expect(own(node, "bg")).toEqual([["t.foreground0D"]]);
  expect(own(node, "max_w")).toEqual([[140]]);
  expect(own(node, "tooltip")).toEqual([["main"]]);
  expect(own(node.kids[0] as Node, "text_color")).toEqual([["t.unknown"]]);
  expect(own(node.kids[1] as Node, "truncate")).toEqual([[]]);
  expect(svgs(tag("p", { icon: "building-2", label: "Team", chevron: true, onClick() {} }, t))).toEqual(["mods/kit/icons/building-2.svg", "mods/kit/icons/chevron-down.svg"]);
});

test("a segment is 28 px, the chosen one on a light fill in the foreground", () => {
  const on = segment("board", { icon: "square-kanban", label: "Board", selected: true, onClick() {} }, t) as Node;
  expect(own(on, "h")).toEqual([[28]]);
  expect(own(on, "px")).toEqual([[10]]);
  expect(own(on, "bg")).toEqual([["t.foreground14"]]);
  expect(own(on, "text_color")).toEqual([["t.foreground"]]);
  const off = segment("list", { icon: "list", onClick() {} }, t) as Node;
  expect(own(off, "px")).toEqual([[7]]);
  expect(own(off, "bg")).toEqual([]);
  expect(own(off, "text_color")).toEqual([["t.muted"]]);
});

test("a pane tile is a 24 px square with 7 px corners on a light fill", () => {
  const node = paneTile("x", t) as Node;
  expect(own(node, "size")).toEqual([[24]]);
  expect(own(node, "rounded")).toEqual([[7]]);
  expect(own(node, "bg")).toEqual([["t.foreground0D"]]);
});

test("an input is 32 px with 9 px corners, an accent line while focused, a search glyph or a dashed start", () => {
  const state = {} as any;
  const focused = input(state, t) as Node;
  expect(own(focused, "h")).toEqual([[32]]);
  expect(own(focused, "rounded")).toEqual([[9]]);
  expect(own(focused, "border_color")).toEqual([["t.accentB3"]]);
  expect(own(input(state, t, { focused: false }) as Node, "border_color")).toEqual([["t.foreground14"]]);
  expect(svgs(input(state, t, { kind: "search" }))).toEqual(["mods/kit/icons/search.svg"]);
  const start = input(state, t, { kind: "start", focused: false }) as Node;
  expect(own(start, "border_dashed")).toEqual([[]]);
  expect(svgs(start)).toEqual(["mods/kit/icons/plus.svg"]);
});

test("a view card is a surface card with 14 px corners, a light line and a medium shadow", () => {
  const node = viewCard("today", t) as Node;
  expect(node.key).toBe("today");
  expect(own(node, "bg")).toEqual([["t.surface"]]);
  expect(own(node, "rounded")).toEqual([[14]]);
  expect(own(node, "border_color")).toEqual([["t.foreground12"]]);
  expect(own(node, "shadow_md")).toEqual([[]]);
});

test("a program's icon is its picture, or its glyph tinted in its tile color, or the color given", () => {
  const picture = programIcon({ icon: "icons/zed.png" }, { size: 12 }, t) as Node;
  expect(picture.calls.some(([call, args]) => call === "image" && args[0] === "icons/zed.png")).toBe(true);
  const tinted = programIcon({ icon: "icons/claude.svg", tint: true, tile: "#d97757" }, {}, t) as Node;
  expect(svgs(tinted)).toEqual(["icons/claude.svg"]);
  expect(tinted.calls).toContainEqual(["text_color", ["#d97757"]]);
  expect((programIcon({ icon: "icons/claude.svg", tint: true }, { color: t.muted }, t) as Node).calls).toContainEqual(["text_color", ["t.muted"]]);
});

test("a program without an icon draws nothing, or the fallback glyph in muted", () => {
  expect(programIcon({ name: "zsh" }, {}, t)).toBeNull();
  const fallback = programIcon(null, { fallback: "terminal" }, t) as Node;
  expect(svgs(fallback)).toEqual(["mods/kit/icons/terminal.svg"]);
  expect(fallback.calls).toContainEqual(["text_color", ["t.muted"]]);
});

test("a step card is the surface with 10 px corners, 8 px in and a faint line", () => {
  const node = stepCard(t) as Node;
  expect(own(node, "p")).toEqual([[8]]);
  expect(own(node, "rounded")).toEqual([[10]]);
  expect(own(node, "bg")).toEqual([["t.surface"]]);
  expect(own(node, "border_color")).toEqual([["t.foreground0F"]]);
});

test("a detail line is a faint rule over a 26 px row, its mark and detail in its color", () => {
  const node = detailLine("Tests", { detail: "failure", color: "t.blocked", mark: "exclamation" }, t) as Node;
  expect(own(node.kids[0] as Node, "bg")).toEqual([["t.foreground0A"]]);
  const row = node.kids[1] as Node;
  expect(own(row, "h")).toEqual([[26]]);
  expect(texts(row)).toEqual(["Tests", "failure"]);
  expect(svgs(row)).toEqual(["mods/kit/icons/exclamation.svg"]);
});

test("a timeline step colors its name and note by where it stands", () => {
  const note = (options: Record<string, unknown>) => {
    const node = timelineStep("s", { name: "Ship", note: "n", ...options }, t) as Node;
    return walk(node).find((n) => n.texts.includes("n")) as Node;
  };
  expect(own(note({ node: "done" }), "text_color")).toEqual([["t.done"]]);
  expect(own(note({ node: "done" }), "opacity")).toEqual([[0.75]]);
  expect(own(note({ node: "current", current: true }), "text_color")).toEqual([["t.accent"]]);
  expect(own(note({ node: "bad", current: true }), "text_color")).toEqual([["t.blocked"]]);
  expect(own(note({}), "text_color")).toEqual([["t.unknown"]]);
  const name = walk(timelineStep("s", { name: "Ship", node: "current", current: true }, t) as Node).find((n) => n.texts.includes("Ship")) as Node;
  expect(own(name, "font_semibold")).toEqual([[]]);
});

test("a timeline step's chevron points down while it is open, and its body sits 8 px under the name", () => {
  const open = timelineStep("s", { name: "Task", node: "done", chevron: "down", body: "the body" }, t) as Node;
  expect(svgs(open)).toContain("mods/kit/icons/chevron-down.svg");
  expect(texts(open)).toContain("the body");
  expect(svgs(timelineStep("s", { name: "Task", node: "done", chevron: "right" }, t))).toContain("mods/kit/icons/chevron-right.svg");
  const last = timelineStep("s", { name: "Clear", last: true }, t) as Node;
  expect(walk(last).filter((n) => own(n, "w").some(([w]) => w === 1.5))).toEqual([]);
});

test("a check row being asked sits on the selection with an accent edge, its state as a chip", () => {
  const asking = checkRow("c", { code: "D02", steps: "Reply", expected: "It reopens", state: "asking" }, t) as Node;
  expect(own(asking, "bg")).toEqual([["t.selection"]]);
  expect(own(asking, "border_color")).toEqual([["t.accent80"]]);
  expect(texts(asking)).toEqual(["D02", "Reply", "asking", "→ It reopens"]);
  const chipNode = walk(asking).find((n) => n.texts.includes("asking")) as Node;
  expect(own(chipNode, "bg")).toEqual([["t.working1F"]]);
  const pending = checkRow("p", { code: "D03", steps: "Run", expected: "Left out", state: "pending" }, t) as Node;
  expect(own(pending, "bg")).toEqual([]);
  expect(own(walk(pending).find((n) => n.texts.includes("pending")) as Node, "bg")).toEqual([["t.foreground0F"]]);
  expect(texts(checkRow("s", { code: "D01", steps: "Close", expected: "Quiet", state: "sent", label: "sent" }, t))).toContain("sent");
});

test("a lane row draws a dot per step: done ones faded, the current one in its color, the rest as rings", () => {
  const node = laneRow("l", { color: "t.blocked", code: "T-1", title: "A task", step: "Check", why: "asks", dots: ["done", "current", "todo"] }, t) as Node;
  const dots = walk(node).filter((n) => own(n, "size").some(([size]) => size === 6));
  expect(dots.map((n) => own(n, "bg")[0]?.[0] ?? own(n, "border_color")[0]?.[0])).toEqual(["t.done", "t.blocked", "t.dim"]);
  expect(own(dots[0] as Node, "opacity")).toEqual([[0.6]]);
  expect(texts(node)).toEqual(["T-1", "A task", "Check", "asks"]);
  expect(own(node.kids.at(-1) as Node, "bg")).toEqual([["t.foreground0A"]]);
  expect(laneRow("l", { color: "t.done", code: "T", title: "x", step: "s", last: true }, t).kids).toHaveLength(1);
});

test("the next step is a full-width large primary button with where it goes under it", () => {
  const node = nextStep("next", { label: "Run it", icon: "play", target: "the agent", onClick() {} }, t) as Node;
  const button = node.kids[0] as Node;
  expect(own(button, "h")).toEqual([[34]]);
  expect(own(button, "bg")).toEqual([["t.solid"]]);
  expect(own(button, "w_full")).toEqual([[]]);
  expect(texts(node)).toEqual(["Run it", "→ the agent"]);
});

test("a release card puts its screenshots two to a row", () => {
  const shots = [1, 2, 3].map((n) => ({ id: `shot-${n}`, image: `/s/${n}.png`, caption: `Shot ${n}` }));
  const node = releaseCard({ heading: "Release 4", title: "Title", shots }, t) as Node;
  const images = walk(node).filter((n) => n.calls.some(([c]) => c === "image"));
  expect(images).toHaveLength(3);
  expect(texts(node)).toEqual(["RELEASE 4", "Title", "Shot 1", "Shot 2", "Shot 3"]);
});

test("an empty state centers its title and detail under a 32 px tile", () => {
  const node = emptyState({ title: "Nothing here", detail: "Why" }, t) as Node;
  expect(own(node.kids[0] as Node, "size")).toEqual([[32]]);
  expect(svgs(node)).toEqual(["mods/kit/icons/command.svg"]);
  expect(texts(node)).toEqual(["Nothing here", "Why"]);
  expect(texts(emptyState({ title: "Reading" }, t))).toEqual(["Reading"]);
});

test("the last click's line has a check in done when it worked and an exclamation in working when it didn't", () => {
  const ok = lastClick("Sent", {}, t) as Node;
  expect(svgs(ok)).toEqual(["mods/kit/icons/check.svg"]);
  expect(own(ok.kids[1] as Node, "text_color")).toEqual([["t.done"]]);
  const failed = lastClick("Not sent", { ok: false }, t) as Node;
  expect(svgs(failed)).toEqual(["mods/kit/icons/exclamation.svg"]);
  expect(own(failed.kids[1] as Node, "text_color")).toEqual([["t.working"]]);
});

test("a profile button says the flow with an accent dot, or Off with a dim one", () => {
  const on = profile("p", { label: "Work", onClick() {} }, t) as Node;
  expect(own(on, "h")).toEqual([[24]]);
  expect(own(on.kids[0] as Node, "bg")).toEqual([["t.accent"]]);
  expect(texts(on)).toEqual(["Work"]);
  const off = profile("p", { off: true, onClick() {} }, t) as Node;
  expect(own(off.kids[0] as Node, "bg")).toEqual([["t.dim"]]);
  expect(texts(off)).toEqual(["Off"]);
});

test("a chip can be the 16 px subtask tag, or carry an icon in place of its dot", () => {
  const xs = chip("Subtask", { size: "xs" }, t) as Node;
  expect(own(xs, "h")).toEqual([[16]]);
  expect(own(xs, "rounded")).toEqual([[4]]);
  expect(own(xs, "text_size")).toEqual([[10.5]]);
  const flagged = chip("High", { size: "md", icon: "flag", iconColor: "t.working" }, t) as Node;
  expect(svgs(flagged)).toEqual(["mods/kit/icons/flag.svg"]);
  expect(own(flagged.kids[0] as Node, "text_color")).toEqual([["t.working"]]);
});

test("a button with a width limit cuts its label to fit", () => {
  const node = button("b", { label: "A long label for a small place", maxWidth: 210, onClick() {} }, t) as Node;
  expect(own(node, "max_w")).toEqual([[210]]);
  expect(own(node.kids.at(-1) as Node, "truncate")).toEqual([[]]);
});

test("a segment group holds its segments 2 px apart on the surface", () => {
  const node = segmentGroup("g", [segment("a", { label: "A", onClick() {} }, t), segment("b", { label: "B", onClick() {} }, t)], t) as Node;
  expect(own(node, "p")).toEqual([[3]]);
  expect(own(node, "rounded")).toEqual([[11]]);
  expect(node.kids).toHaveLength(2);
});

test("a card link is a 26 px chip with its label and an arrow", () => {
  const node = cardLink("l", { label: "GitHub", onClick() {} }, t) as Node;
  expect(own(node, "h")).toEqual([[26]]);
  expect(own(node, "bg")).toEqual([["t.foreground08"]]);
  expect(texts(node)).toEqual(["GitHub"]);
  expect(svgs(node)).toEqual(["mods/kit/icons/arrow-up-right.svg"]);
});

test("a stat card shows its value large, or a word smaller and muted, over its legend", () => {
  const node = statCard("s", { icon: "bot", label: "Agents", value: 4, legend: [{ text: "1 needs you", color: "t.blocked" }] }, t) as Node;
  expect(texts(node)).toEqual(["Agents", "4", "1 needs you"]);
  const value = walk(node).find((n) => n.texts.includes("4")) as Node;
  expect(own(value, "text_size")).toEqual([[30]]);
  const word = walk(statCard("s", { icon: "list", label: "Tasks", value: "Connect" }, t) as Node).find((n) => n.texts.includes("Connect")) as Node;
  expect(own(word, "text_size")).toEqual([[15]]);
  expect(own(word, "text_color")).toEqual([["t.muted"]]);
});

test("the rows are 58, 56, 52 and 54 px with 10 px corners", () => {
  const face = "face";
  expect(own(needRow("n", { avatar: face, title: "a" }, t) as Node, "h")).toEqual([[58]]);
  expect(own(flightRow("f", { avatar: face, title: "a", step: "s", color: "t.done", segments: ["done"] }, t) as Node, "h")).toEqual([[56]]);
  expect(own(prRow("p", { avatar: face, title: "a", checks: { icon: "circle", color: "t.dim", text: "No checks" } }, t) as Node, "h")).toEqual([[52]]);
  expect(own(taskRow("r", { ring: "t.dim", title: "a" }, t) as Node, "h")).toEqual([[54]]);
  expect(own(needRow("n", { avatar: face, title: "a" }, t) as Node, "rounded")).toEqual([[10]]);
});

test("a flight row draws one bar per step: done ones faded, the current one in its color", () => {
  const node = flightRow("f", { avatar: "x", title: "a", step: "Check", color: "t.blocked", count: "2/3", segments: ["done", "current", "todo"] }, t) as Node;
  const bars = walk(node).filter((n) => own(n, "h").some(([h]) => h === 4));
  expect(bars.map((n) => own(n, "bg")[0][0])).toEqual(["t.doneB3", "t.blocked", "t.foreground14"]);
});

test("a log line is time, who, what in its color and the note, in the given font", () => {
  const node = logLine("l", { time: "14:12", who: "nuoh", what: "merged", color: "t.done", note: "#412", font: "Mono" }, t) as Node;
  expect(texts(node)).toEqual(["14:12", "nuoh", "merged", "#412"]);
  expect(own(node, "font_family")).toEqual([["Mono"]]);
  expect(own(node.kids[2] as Node, "text_color")).toEqual([["t.done"]]);
});

test("a task card lights its line when hovered and turns it accent while its task is open", () => {
  const line = (options: Record<string, unknown>) => own(taskCard("c", { code: "T-1", title: "a", ...options }, t) as Node, "border_color")[0][0];
  expect(line({})).toBe("t.foreground0F");
  expect(line({ hovered: true })).toBe("t.foreground1F");
  expect(line({ open: true })).toBe("t.accent");
  expect(own(taskCard("c", { code: "T-1", title: "a", hovered: true }, t) as Node, "bg")).toEqual([["t.selected"]]);
});

test("a column head and a meta mark keep the design system's sizes", () => {
  const head = columnHead({ color: "t.working", label: "In progress", count: 2 }, t) as Node;
  expect(own(head, "h")).toEqual([[40]]);
  expect(texts(head)).toEqual(["In progress", "2"]);
  const mark = meta({ icon: "calendar", text: "Today", color: "t.working" }, t) as Node;
  expect(own(mark.kids[0] as Node, "size")).toEqual([[11]]);
  expect(own(mark.kids[1] as Node, "text_color")).toEqual([["t.working"]]);
});

test("a port shows its state, grows its target under the pointer and keeps a grabbable size when zoomed out", () => {
  const dot = (state: string, z = 1) => port("p", { state }, t, z);
  expect(own(dot("connected").kids[0] as Node, "bg")).toEqual([["t.muted"]]);
  expect(own(dot("target").kids[0] as Node, "bg")).toEqual([["t.accent"]]);
  expect(own(dot("under"), "bg")).toEqual([["t.accent4D"]]);
  expect(own(dot("under").kids[0] as Node, "size")).toEqual([[PORT.under]]);
  expect(own(dot("refused").kids[0] as Node, "border_color")).toEqual([["t.blocked"]]);
  expect(own(dot("dimmed"), "opacity")).toEqual([[0.25]]);
  expect(own(dot("hidden"), "opacity")).toEqual([[0]]);
  expect(own(dot("idle", 0.5), "size")).toEqual([[PORT.hit]]);
  expect(own(dot("idle", 3), "size")).toEqual([[PORT.hit * 2]]);
  expect(own(dot("idle", 0.5).kids[0] as Node, "size")).toEqual([[PORT.dot * 0.5]]);
});

test("a port takes the shape of what it carries: a circle for text, a rounded square for an image, a diamond for a file", () => {
  const shaped = (shape: string, state = "connected") => port("p", { state, shape }, t);
  expect(own(shaped("text").kids[0] as Node, "rounded")).toEqual([[PORT.dot]]);
  expect(own(shaped("image").kids[0] as Node, "rounded")).toEqual([[3]]);
  expect(svgs(shaped("file"))).toEqual(["mods/kit/icons/diamond-fill.svg"]);
  expect(svgs(shaped("file", "idle"))).toEqual(["mods/kit/icons/diamond.svg"]);
  expect(svgs(shaped("file", "refused"))).toEqual(["mods/kit/icons/diamond.svg"]);
});

test("a template chip is the reference on accent, filled when selected, red with its reason when broken", () => {
  const chip = (options: Record<string, unknown>) => templateChip("c", { label: "input.task", ...options }, t);
  expect(texts(chip({}))).toEqual(["input.task"]);
  expect(own(chip({}), "bg")).toEqual([["t.accent24"]]);
  expect(own(chip({ selected: true }), "bg")).toEqual([["t.accent"]]);
  expect(own(chip({ problem: "There is no step" }), "text_color")).toEqual([["t.blocked"]]);
  expect(own(chip({ problem: "There is no step" }), "tooltip")).toEqual([["There is no step"]]);
  expect(own(chip({ height: 12 }), "h")).toEqual([[12]]);
});

test("the list of what a step can use groups its rows, marks the chosen one and picks on a click", () => {
  const picked: string[] = [];
  const groups = [{ label: "INPUTS", items: [{ ref: "input.task", hint: "Task" }] }, { label: "RUN", items: [{ ref: "run.id", hint: "run" }, { ref: "run.number", hint: "run" }] }];
  const menu = refMenu("m", { groups, index: 1, onPick: (ref: string) => picked.push(ref) }, t);
  expect(texts(menu)).toEqual(expect.arrayContaining(["INPUTS", "input.task", "Task", "RUN", "run.id", "run.number"]));
  expect(own(byKey(menu, "m-1"), "bg")).toEqual([["t.foreground0F"]]);
  click(byKey(menu, "m-2"));
  expect(picked).toEqual(["run.number"]);
  expect(refMenuHeight(groups)).toBe(REF_MENU.pad + 2 * REF_MENU.head + 3 * REF_MENU.row + REF_MENU.foot);
});

test("a step's earlier runs are dots in their status, the shown one ringed, each with its tooltip and click", () => {
  let picked = -1;
  const strip = historyStrip("h", { dots: [{ tone: "done", tooltip: "Run #1" }, { tone: "blocked", shown: true, onClick: () => (picked = 1) }, { hollow: true }], count: "2 of 3" }, t);
  expect(texts(strip)).toContain("2 of 3");
  expect(own(byKey(strip, "h-0").kids[0] as Node, "bg")).toEqual([["t.done"]]);
  expect(own(byKey(strip, "h-0"), "tooltip")).toEqual([["Run #1"]]);
  expect(own(byKey(strip, "h-1"), "border_color")).toEqual([["t.accent"]]);
  expect(own(byKey(strip, "h-2").kids[0] as Node, "border_color")).toEqual([["t.dim"]]);
  click(byKey(strip, "h-1"));
  expect(picked).toBe(1);
});

test("a result can be an image with its name and Open, a file with Open, or come back to the latest run", () => {
  let opened = 0;
  let back = 0;
  const shot = nodeResult({ head: "RESULT", image: { path: "data/x.png", name: "x.png", openId: "o", onOpen: () => (opened += 1) }, back: { id: "b", label: "Back to latest", onClick: () => (back += 1) } }, t);
  expect(texts(shot)).toEqual(expect.arrayContaining(["RESULT", "Back to latest", "x.png", "Open"]));
  expect(walk(shot).flatMap((node) => own(node, "image").map(([path]) => path))).toEqual(["data/x.png"]);
  click(byKey(shot, "o"));
  click(byKey(shot, "b"));
  expect([opened, back]).toEqual([1, 1]);
  const file = nodeResult({ file: { name: "plan.md", openId: "f", onOpen: () => {} } }, t);
  expect(svgs(file)).toEqual(["mods/kit/icons/file-text.svg"]);
});

test("a connection's look follows its state", () => {
  expect(edgeLook("idle", t)).toEqual({ color: "t.dim", width: EDGE.width, dash: EDGE.dash });
  expect(edgeLook("done", t)).toEqual({ color: "t.done99", width: EDGE.width, dash: null });
  expect(edgeLook("running", t).color).toBe("t.working");
  expect(edgeLook("selected", t)).toEqual({ color: "t.accent", width: EDGE.selected, dash: null });
  expect(edgeLook("refused", t).color).toBe("t.blocked");
});

test("a node's state sets its line, its label's icon and its fade", () => {
  const shell = (state: string) => nodeShell("n", { kind: "agent", name: "review", meta: "0:42", state, body: [] }, t);
  const card = (node: Node) => node.kids[1] as Node;
  expect(own(card(shell("idle")), "border_color")).toEqual([["t.foreground14"]]);
  expect(own(card(shell("selected")), "border")).toEqual([[1.5]]);
  expect(own(card(shell("selected")), "border_color")).toEqual([["t.accent66"]]);
  expect(own(card(shell("running")), "border_color")).toEqual([["t.working"]]);
  expect(calls(shell("running"), "spin")).toEqual([[900]]);
  expect(svgs(shell("done"))).toEqual(["mods/kit/icons/check.svg"]);
  expect(svgs(shell("failed"))).toEqual(["mods/kit/icons/circle-x.svg"]);
  expect(svgs(shell("waiting"))).toEqual(["mods/kit/icons/flag.svg"]);
  expect(svgs(shell("idle"))).toEqual(["mods/kit/icons/bot.svg"]);
  expect(own(shell("skipped"), "opacity")).toEqual([[0.5]]);
  expect(texts(shell("idle"))).toEqual(["review", "0:42"]);
});

test("a node scales with the zoom, its text and fields included", () => {
  const node = nodeShell("n", { kind: "run", name: "test", body: [nodeField("bun test", t, { z: 2, rows: 1, mono: "JetBrains Mono" })] }, t, 2);
  expect(own(node, "w")).toEqual([[600]]);
  const field = (node.kids[1] as Node).kids[0] as Node;
  expect(own(field, "h")).toEqual([[68]]);
  expect(own(field, "text_size")).toEqual([[24]]);
  expect(own(field, "font_family")).toEqual([["JetBrains Mono"]]);
  expect(own(nodeField("x", t, { focused: true }), "border_color")).toEqual([["t.accentB3"]]);
});

test("a node's button runs its click once, not through the node, and not while disabled", () => {
  let clicks = 0;
  const go = nodeButton("b", { label: "Run step", icon: "play", onClick: () => clicks++ }, t);
  const stopped = { stopped: 0, stop_propagation() { this.stopped += 1; } };
  click(go, stopped);
  expect(clicks).toBe(1);
  expect(stopped.stopped).toBe(1);
  click(nodeButton("d", { label: "Run step", icon: "play", disabled: true, onClick: () => clicks++ }, t), stopped);
  expect(clicks).toBe(1);
  expect(own(nodeButton("p", { label: "Approve", icon: "check", variant: "primary", onClick() {} }, t), "bg")).toEqual([["t.solid"]]);
  expect(own(nodeButton("r", { label: "Reject", icon: "x", variant: "danger", onClick() {} }, t), "bg")).toEqual([["t.blocked1F"]]);
});

test("the result shows typed fields as rows, and a branch row says whether it was taken", () => {
  expect(texts(nodeResult({ head: "ANSWER", fields: { blocking: 0, summary: "Clean" } }, t))).toEqual(["ANSWER", "blocking", "0", "summary", "Clean"]);
  expect(own(branchRow("y", { label: "Yes", taken: true }, t), "bg")).toEqual([["t.done1A"]]);
  expect(own(branchRow("n", { label: "No", taken: false }, t), "opacity")).toEqual([[0.5]]);
  expect(texts(nodeCheck("c", { label: "Goes on when it fails", checked: true }, t))).toEqual(["Goes on when it fails"]);
  expect(svgs(nodeCheck("c", { label: "x", checked: true }, t))).toEqual([iconPath("check")]);
  expect(svgs(nodeCheck("c", { label: "x" }, t))).toEqual([]);
  expect(texts(agentPicker("a", { name: "Claude", model: "opus" }, t))).toEqual(["Claude", "opus"]);
  expect(texts(edgeBadge("b", { label: "up to 3×" }, t))).toEqual(["up to 3×"]);
  const steps: number[] = [];
  const badge = edgeBadge("b", { label: "up to 3×", selected: true, onLess: () => steps.push(-1), onMore: () => steps.push(1) }, t);
  expect(svgs(badge)).toEqual([iconPath("minus"), iconPath("repeat"), iconPath("plus")]);
  expect(own(badge, "bg")).toEqual([["t.raised"]]);
  expect(own(badge, "border_color")).toEqual([["t.accent80"]]);
  click(byKey(badge, "b-more"), { stop_propagation() {} });
  click(byKey(badge, "b-less"), { stop_propagation() {} });
  expect(steps).toEqual([1, -1]);
  expect(svgs(edgeBadge("b", { label: "x", onLess() {}, onMore() {} }, t))).toEqual([iconPath("repeat")]);
  expect(own(refusal("Already connected", t), "bg")).toEqual([["t.blocked1F"]]);
});

test("triggers and outputs draw their kind's icon, and a missed schedule says so in blocked", () => {
  const icons = { schedule: "clock", webhook: "webhook", event: "zap", file: "file-plus", notify: "bell", write: "file-pen", comment: "message-square" };
  for (const [kind, name] of Object.entries(icons)) {
    expect(NODE_ICON[kind]).toBe(name);
    expect(svgs(nodeShell("n", { kind, name: kind, body: [] }, t))).toEqual([iconPath(name)]);
    expect(ICONS).toContain(name);
  }
  const missed = nodeShell("n", { kind: "schedule", name: "every-hour", meta: "Missed 3", state: "missed", body: [] }, t);
  expect(svgs(missed)).toEqual([iconPath("clock")]);
  expect(calls(missed, "text_color")).toContainEqual(["t.blocked"]);
});

test("the trigger line, the segment, the toggle and the space picker", () => {
  const line = triggerLine("l", { icon: "calendar-clock", text: "Next run · Mon 09:00" }, t);
  expect(texts(line)).toEqual(["Next run · Mon 09:00"]);
  expect(calls(line, "text_color")).toContainEqual(["t.muted"]);
  expect(calls(triggerLine("l", { icon: "circle-alert", text: "Missed 3", tone: "blocked" }, t), "text_color")).toContainEqual(["t.blocked"]);
  expect(texts(nodeHead("URL", t))).toEqual(["URL"]);

  const picked: string[] = [];
  const segment = nodeSegment("s", { items: [{ id: "every", label: "Every" }, { id: "at", label: "At" }], on: "at", onPick: (id: string) => picked.push(id) }, t);
  expect(texts(segment)).toEqual(["Every", "At"]);
  const stop = { stop_propagation() {} };
  click(byKey(segment, "s-every"), stop);
  click(byKey(segment, "s-at"), stop);
  expect(picked).toEqual(["every"]);

  let toggled = 0;
  const on = nodeToggle("d", { label: "M", on: true, width: 28, onClick: () => toggled++ }, t);
  expect(own(on, "w")).toEqual([[28]]);
  expect(own(on, "border_color")).toEqual([["t.accent66"]]);
  expect(own(nodeToggle("d", { label: "S" }, t), "border_color")).toEqual([["t.foreground14"]]);
  click(on, stop);
  expect(toggled).toBe(1);

  expect(texts(spacePicker("p", { name: "nuoh" }, t))).toEqual(["RUNS IN", "nuoh"]);
  expect(texts(spacePicker("p", {}, t))).toEqual(["RUNS IN", "Pick a space"]);
  expect(svgs(agentPicker("a", { icon: "github", name: "GitHub" }, t))).toEqual([iconPath("github"), iconPath("chevron-down")]);
  expect(own(nodeButton("c", { label: "Choose…", fill: false, onClick() {} }, t), "flex_1")).toEqual([]);
  expect(svgs(nodeButton("c", { label: "Choose…", fill: false, onClick() {} }, t))).toEqual([]);
});

test("the bars: the tool shows selected, the zoom shows its percent, the toolbar's delete turns red", () => {
  const bar = canvasBar("c", { tool: "hand" }, t);
  expect(texts(bar)).toEqual(["Add node"]);
  expect(svgs(bar)).toEqual(["mods/kit/icons/mouse-pointer-2.svg", "mods/kit/icons/hand.svg", "mods/kit/icons/search.svg", "mods/kit/icons/plus.svg"]);
  expect(texts(zoomBar("z", { percent: 82.4 }, t))).toEqual(["82%"]);
  expect(svgs(nodeToolbar("t", { answer: true }, t))).toEqual(["mods/kit/icons/list-checks.svg", "mods/kit/icons/copy-plus.svg", "mods/kit/icons/trash-2.svg"]);
  expect(svgs(nodeToolbar("t", {}, t))).toEqual(["mods/kit/icons/copy-plus.svg", "mods/kit/icons/trash-2.svg"]);
  expect(calls(nodeToolbar("t", { hot: true }, t), "bg")).toContainEqual(["t.blocked1F"]);
});

test("the minimap draws a block per node and the view; the run pill takes its status's tone", () => {
  const map = minimap("m", { blocks: [{ x: 1, y: 2, w: 1, h: 1, color: "t.done" }], view: { x: 0, y: 0, w: 50, h: 40 } }, t);
  expect(walk(map).filter((node) => own(node, "absolute").length)).toHaveLength(2);
  expect(texts(runPill("r", { status: "waiting", number: 3, at: "Waiting at ship" }, t))).toEqual(["Needs you", "#3", "Waiting at ship"]);
  expect(texts(runPill("r", { status: "done", number: 2 }, t))).toEqual(["Done", "#2"]);
  const menu = addNodeMenu("a", { groups: [{ label: "Steps", items: [{ id: "agent", icon: "bot", label: "Agent", note: "a task" }] }, { label: "Flow", items: [] }] }, t);
  expect(texts(menu)).toEqual(["STEPS", "Agent", "a task"]);
});

test("a divider is a 1 px line in a faint foreground", () => {
  const line = divider(t) as Node;
  expect(own(line, "h")).toEqual([[1]]);
  expect(own(line, "bg")).toEqual([["t.foreground0A"]]);
});

test("a popover is a raised surface with 10 px corners, a faint line and a large shadow", async () => {
  const { div } = await import("gpui-kit");
  const surface = popover(div(), t) as Node;
  expect(own(surface, "rounded")).toEqual([[10]]);
  expect(own(surface, "bg")).toEqual([["t.raised"]]);
  expect(own(surface, "border_color")).toEqual([["t.foreground1F"]]);
  expect(own(surface, "shadow_lg")).toEqual([[]]);
});

test("the trust notice says who wrote the workflow and lists what it runs, in the given font", () => {
  const notice = trustNotice("trust", { title: "Written in app, not by you", note: "Read them first:", lines: ["agent: claude", "run: bun test"], font: "Mono" }, t) as Node;
  expect(texts(notice)).toEqual(["Written in app, not by you", "Read them first:", "agent: claude", "run: bun test"]);
  expect(svgs(notice)).toEqual(["mods/kit/icons/circle-alert.svg"]);
  expect(own(notice, "border_color")).toEqual([["t.accent59"]]);
  expect(walk(notice).flatMap((n) => own(n, "font_family"))).toEqual([["Mono"], ["Mono"]]);
});

test("the run worktree shows the branch a run makes, after its label", () => {
  const line = runWorktree("tree", { label: "New worktree", branch: "flow/x-3" }, t) as Node;
  expect(texts(line)).toEqual(["New worktree", "flow/x-3"]);
  expect(svgs(line)).toEqual(["mods/kit/icons/git-branch.svg"]);
  expect(own(line, "h")).toEqual([[28]]);
});

describe("the sidebar's rows and the rail, at the design system's sizes", () => {
  const byKid = (node: Node, match: (one: Node) => boolean) => walk(node).find(match) as Node;

  test("an agent row is 54 px with a 30 px avatar and the program's badge, its title in the subtle gray", () => {
    const face = agentAvatar({ name: "app", look: { fill: "t.ansi4", letter: "t.canvas" }, program: { icon: "icons/claude.svg", tint: false } }, t);
    const row = agentRow("ag", { avatar: face, name: "app", chip: statusChip("working", t), time: "2m", title: "lane status" }, t) as Node;
    expect(own(row, "h")).toEqual([[AGENT_ROW]]);
    expect([own(row, "gap"), own(row, "px"), own(row, "rounded")]).toEqual([[[11]], [[8]], [[10]]]);
    expect(texts(row)).toEqual(["A", "app", "Working", "2m", "lane status"]);
    expect(own(byKid(row, (one) => one.texts.includes("lane status")), "text_color")).toEqual([["t.unknown"]]);
    expect(own(byKid(row, (one) => one.texts.includes("2m")), "text_color")).toEqual([["t.dim"]]);
    const badge = byKid(face as Node, (one) => own(one, "left").length > 0);
    expect([own(badge, "left"), own(badge, "top"), own(badge, "w"), own(badge, "h"), own(badge, "bg")]).toEqual([[[17]], [[19]], [[17]], [[14]], [["t.canvas"]]]);
    expect(own(row, "bg")).toEqual([]);
    expect(own(agentRow("ag", { avatar: face, name: "app", title: "x", selected: true }, t) as Node, "bg")).toEqual([["t.foreground0F"]]);
  });

  test("an agent row's time and title take the colors they are given", () => {
    const row = agentRow("ag", { avatar: avatar("a", { fill: "t.dim", letter: "t.canvas" }), name: "app", time: "4m", timeColor: "t.blocked", title: "Reading files", titleColor: "t.muted" }, t) as Node;
    expect(own(byKid(row, (one) => one.texts.includes("4m")), "text_color")).toEqual([["t.blocked"]]);
    expect(own(byKid(row, (one) => one.texts.includes("Reading files")), "text_color")).toEqual([["t.muted"]]);
  });

  test("a space row is 36 px, or 48 with its branch under the name, and shows behind with an arrow", () => {
    const plain = spaceRow("s", { avatar: { name: "app", fill: "#8b7cf6", letter: "t.canvas" }, name: "app", behind: 10, status: "working" }, t) as Node;
    expect([own(plain, "h"), own(plain, "pl"), own(plain, "pr"), own(plain, "rounded")]).toEqual([[[SPACE_ROW.plain]], [[6]], [[8]], [[8]]]);
    expect(svgs(plain)).toEqual(["mods/kit/icons/arrow-down.svg"]);
    expect(texts(plain)).toEqual(["A", "app", "10"]);
    const branch = spaceRow("s", { avatar: { name: "app", fill: "#8b7cf6", letter: "t.canvas" }, name: "app", branch: "fix/x" }, t) as Node;
    expect(own(branch, "h")).toEqual([[SPACE_ROW.branch]]);
    expect(own(byKid(branch, (one) => one.texts.includes("fix/x")), "text_color")).toEqual([["t.unknown"]]);
  });

  test("a worktree row's node is hollow when closed, filled in the space's color when open, and a ring when active", () => {
    const node = (row: Node) => row.kids.find((kid) => own(kid, "left").length > 0 && [8, 14].includes(own(kid, "size")[0]?.[0] as number)) as Node;
    const closed = worktreeRow("w", { name: "a", node: "closed", color: "#8b7cf6" }, t) as Node;
    expect([own(node(closed), "bg"), own(node(closed), "border_color")]).toEqual([[["t.surface"]], [["#8b7cf6AA"]]]);
    const open = worktreeRow("w", { name: "a", node: "open", color: "#8b7cf6" }, t) as Node;
    expect(own(node(open), "bg")).toEqual([["#8b7cf6AA"]]);
    const active = worktreeRow("w", { name: "a", node: "active", color: "#8b7cf6", status: "working", lane: { text: "Task", why: "next" } }, t) as Node;
    expect([own(node(active), "size"), own(node(active), "left"), own(node(active), "top")]).toEqual([[[14]], [[24]], [[10]]]);
    const dot = active.kids.find((kid) => svgs(kid).includes("mods/kit/icons/center-dot.svg")) as Node;
    expect([own(dot, "size"), own(dot, "left"), own(dot, "top"), own(dot, "text_color")]).toEqual([[[14]], [[24]], [[10]], [["t.working"]]]);
    expect(own(active, "h")).toEqual([[WORKTREE_ROW.lane]]);
    expect(own(byKid(active, (one) => one.texts.includes("a")), "text_color")).toEqual([["t.foreground"]]);
    expect(own(closed, "pl")).toEqual([[40]]);
  });

  test("a worktree row's mark is a small chip in its tone between the name and the counts, with its tooltip", () => {
    const row = worktreeRow("w", { name: "feat/a", node: "closed", color: "#8b7cf6", ahead: 2, mark: { label: "merged", tone: "done", tooltip: "Merged into origin/main" } }, t) as Node;
    const mark = byKey(row, "w-mark");
    expect(own(mark, "tooltip")).toEqual([["Merged into origin/main"]]);
    expect([own(mark.kids[0], "h"), own(mark.kids[0], "text_color"), own(mark.kids[0], "bg")]).toEqual([[[16]], [["t.done"]], [["t.done1A"]]]);
    expect(texts(row)).toEqual(["feat/a", "merged", "2"]);
    expect(texts(worktreeRow("w", { name: "feat/a", node: "open", color: "#8b7cf6", blocks: true, mark: { label: "local", tone: "neutral" } }, t) as Node)).toEqual(["feat/a", "local"]);
    expect(walk(worktreeRow("w", { name: "feat/a", color: "#8b7cf6" }, t) as Node).some((one) => one.key === "w-mark")).toBe(false);
  });

  test("a folder band is 28 px with a fill only under the pointer, and folded with someone waiting shows the alert in its color", () => {
    const band = folderBand("f", { color: "#d9649a", name: "Clients", count: 2 }, t) as Node;
    expect([own(band, "h"), own(band, "bg"), own(band, "rounded")]).toEqual([[[FOLDER_BAND]], [], [[8]]]);
    expect(own(band, "hover")).toHaveLength(1);
    expect(svgs(band)).toEqual(["mods/kit/icons/folder.svg", "mods/kit/icons/chevron-down.svg"]);
    const alert = folderBand("f", { color: "#d9649a", name: "Clients", alert: { text: "1 needs you", color: "t.blocked" }, folded: true }, t) as Node;
    expect(texts(alert)).toEqual(["Clients", "1 needs you"]);
    expect(svgs(alert).at(-1)).toBe("mods/kit/icons/chevron-right.svg");
  });

  test("a rail tile is 40 px with an 11 px corner; selected it gets the faint fill and line, and its badge sits top right", () => {
    const tile = railTile("r", { icon: "terminal", tooltip: "Workspace", selected: true, badge: "t.blocked", onClick() {} }, t) as Node;
    expect([own(tile, "size"), own(tile, "rounded"), own(tile, "bg"), own(tile, "border_color")]).toEqual([[[RAIL_TILE]], [[11]], [["t.foreground14"]], [["t.foreground1F"]]]);
    const badge = tile.kids.at(-1) as Node;
    expect([own(badge, "left"), own(badge, "top"), own(badge, "bg"), own(badge, "border_color")]).toEqual([[[24]], [[5]], [["t.blocked"]], [["t.surface"]]]);
  });
});

describe("the small segment and the code block", () => {
  test("a small segment is 22 px in a 2 px padded group, for a 32 px header", () => {
    const on = segment("formatted", { label: "Formatted", size: "sm", selected: true, onClick() {} }, t) as Node;
    expect([own(on, "h"), own(on, "px"), own(on, "rounded"), own(on, "text_size")]).toEqual([[[22]], [[8]], [[6]], [[12]]]);
    const group = segmentGroup("g", [on], t, { size: "sm" }) as Node;
    expect([own(group, "p"), own(group, "rounded")]).toEqual([[[2]], [[8]]]);
  });

  test("a code block has a 28 px head with its language and Copy, and a body as tall as its lines", async () => {
    const { codeBlock, CODE_BLOCK } = await import("../kit/kit.js");
    const copied: unknown[] = [];
    const node = codeBlock("c", { label: "ts", lines: 3, body: "x", onCopy: (cx: unknown) => copied.push(cx) }, t) as Node;
    const head = byKey(node, "c-head");
    expect(own(head, "h")).toEqual([[CODE_BLOCK.head]]);
    expect(texts(head)).toEqual(["ts", "Copy"]);
    expect(svgs(head)).toEqual(["mods/kit/icons/copy.svg"]);
    expect(own(byKey(node, "c-body"), "h")).toEqual([[3 * CODE_BLOCK.line + 2 * CODE_BLOCK.pad]]);
    click(byKey(node, "c-copy"), { stop_propagation() {} });
    expect(copied).toHaveLength(1);
    expect(own(node, "border_color")).toEqual([["t.border"]]);
  });

  test("a copied block says so with a check, and a marked one takes the selection color", async () => {
    const { codeBlock } = await import("../kit/kit.js");
    const node = codeBlock("c", { label: "", lines: 1, body: "x", copied: true, marked: true, onCopy() {} }, t) as Node;
    expect(texts(byKey(node, "c-head"))).toContain("Copied");
    expect(svgs(byKey(node, "c-head"))).toEqual(["mods/kit/icons/check.svg"]);
    expect(own(node, "border_color")).toEqual([["t.selection"]]);
    expect(own(byKey(node, "c-head"), "bg")).toEqual([["t.selection"]]);
  });

  test("a long block stops growing at 40 lines and scrolls inside", async () => {
    const { codeHeight, CODE_BLOCK } = await import("../kit/kit.js");
    expect(codeHeight(400)).toBe(codeHeight(CODE_BLOCK.lines));
    expect(codeHeight(0)).toBe(codeHeight(1));
  });

  test("code takes its colors from the theme, and Markdown adds its own roles", async () => {
    const { codeSyntax } = await import("../kit/kit.js");
    expect(codeSyntax(t)).toMatchObject({ keyword: "t.ansi5", string: "t.ansi2", comment: "t.dim" });
    expect(codeSyntax(t, { markdown: true })).toMatchObject({ heading: "t.accent", link: "t.ansi4", quote: "t.dim" });
  });

  test("a notice bar is a full-width strip in its tone, with its text and its actions", async () => {
    const { noticeBar } = await import("../kit/kit.js");
    const keep = button("keep", { label: "Keep mine", size: "sm", onClick() {} }, t);
    const node = noticeBar("n", { text: "The file changed on disk while you edited it.", actions: [keep] }, t) as Node;
    expect([own(node, "min_h"), own(node, "bg"), own(node, "border_color")]).toEqual([[[34]], [["t.working14"]], [["t.working66"]]]);
    expect(svgs(node)).toEqual(["mods/kit/icons/triangle-alert.svg"]);
    expect(texts(node)).toEqual(["The file changed on disk while you edited it.", "Keep mine"]);
    expect(own(noticeBar("e", { text: "Could not save", tone: "blocked" }, t) as Node, "bg")).toEqual([["t.blocked14"]]);
  });
});

const { confirmButton, CONFIRM_MS } = await import("../kit/kit.js");

describe("the two-click button", () => {
  const cx = () => {
    const made = { stopped: 0, afters: [] as [number, (cx: unknown) => void][], stop_propagation() {} };
    made.stop_propagation = () => void (made.stopped += 1);
    return Object.assign(made, { timer: { after: (ms: number, work: (cx: unknown) => void) => made.afters.push([ms, work]) } });
  };

  test("at rest it is a small secondary button with its label, icon and tooltip, keeping its press from what is under it", () => {
    const node = confirmButton("c", { label: "Stop", armedLabel: "Send SIGTERM", icon: "square", tooltip: "Stop it", onArm() {} }, t) as Node;
    expect(node.texts).toEqual(["Stop"]);
    expect(svgs(node)).toEqual(["mods/kit/icons/square.svg"]);
    expect(own(node, "h")).toEqual([[22]]);
    expect(own(node, "bg")).toEqual([["t.foreground0D"]]);
    expect(own(node, "tooltip")).toEqual([["Stop it"]]);
    expect(node.handlers["down:left"]).toHaveLength(1);
    expect(node.handlers.down_out).toBeUndefined();
  });

  test("the first click arms it with a token and starts its timeout, which disarms that token", () => {
    const seen: [string, unknown][] = [];
    const context = cx();
    const node = confirmButton("c", { label: "Stop", timeout: 2500, onArm: (_cx: unknown, token: unknown) => seen.push(["arm", token]), onDisarm: (_cx: unknown, token: unknown) => seen.push(["disarm", token]), onConfirm: () => seen.push(["confirm", null]) }, t) as Node;
    click(node, context);
    expect(seen).toHaveLength(1);
    expect(context.afters.map(([ms]) => ms)).toEqual([2500]);
    expect(context.stopped).toBe(1);
    context.afters[0]?.[1](context);
    expect(seen).toEqual([
      ["arm", seen[0]?.[1]],
      ["disarm", seen[0]?.[1]],
    ]);
    expect(CONFIRM_MS).toBe(4000);
  });

  test("armed it shows what will happen in its tone, confirms on the second click and disarms on a press elsewhere", () => {
    const token = {};
    const seen: [string, unknown][] = [];
    const node = confirmButton("c", { label: "Stop", armedLabel: "Send SIGTERM", icon: "square", armedIcon: "zap", armed: token, onConfirm: (_cx: unknown, armed: unknown) => seen.push(["confirm", armed]), onDisarm: (_cx: unknown, armed: unknown) => seen.push(["disarm", armed]) }, t) as Node;
    expect(node.texts).toEqual(["Send SIGTERM"]);
    expect(svgs(node)).toEqual(["mods/kit/icons/zap.svg"]);
    expect(own(node, "bg")).toEqual([["t.blocked1F"]]);
    expect(own(node, "tooltip")).toEqual([["Click again to confirm"]]);
    const context = cx();
    click(node, context);
    expect(context.afters).toHaveLength(0);
    node.handlers.down_out?.[0]?.({}, context);
    expect(seen).toEqual([
      ["confirm", token],
      ["disarm", token],
    ]);
    const accent = confirmButton("a", { label: "Clean up", armedLabel: "Remove 2", tone: "accent", armed: token }, t) as Node;
    expect(own(accent, "bg")).toEqual([["t.accent1F"]]);
  });

  test("busy or disabled, it neither arms nor confirms", () => {
    const seen: string[] = [];
    const busy = confirmButton("c", { label: "Stop", loading: true, armed: {}, onArm: () => seen.push("arm"), onConfirm: () => seen.push("confirm") }, t) as Node;
    expect(svgs(busy)).toEqual(["mods/kit/icons/loader-circle.svg"]);
    expect(busy.texts).toEqual(["Stop"]);
    expect(busy.handlers.down_out).toBeUndefined();
    click(busy, cx());
    click(confirmButton("d", { label: "Stop", disabled: true, onArm: () => seen.push("arm") }, t) as Node, cx());
    expect(seen).toEqual([]);
  });
});

describe("the parts of a task's sheet", () => {
  const press = () => {
    const made = { stopped: 0, stop_propagation() {} };
    made.stop_propagation = () => void (made.stopped += 1);
    return made;
  };

  test("a chip button is a chip with a chevron that takes its own click, lit while its menu is open", async () => {
    const { chipButton } = await import("../kit/kit.js");
    const seen: string[] = [];
    const node = chipButton("s", { text: "In progress", tone: "working", tooltip: "Move", onClick: () => seen.push("open") }, t) as Node;
    expect(texts(node)).toEqual(["In progress"]);
    expect(svgs(node)).toEqual(["mods/kit/icons/chevron-down.svg"]);
    expect(own(node, "tooltip")).toEqual([["Move"]]);
    const context = press();
    node.handlers["down:left"]?.[0]?.({}, context);
    click(node, context);
    expect(seen).toEqual(["open"]);
    expect(context.stopped).toBe(2);
    expect(own(chipButton("o", { text: "Review", tone: "working", open: true }, t) as Node, "bg")).toEqual([["t.working1F"], ["t.working33"]]);
    click(chipButton("d", { text: "To do", disabled: true, onClick: () => seen.push("no") }, t) as Node, press());
    expect(seen).toEqual(["open"]);
  });

  test("a confirm card asks in its tone, with a note, a problem and its buttons", async () => {
    const { confirmCard } = await import("../kit/kit.js");
    const node = confirmCard("m", { title: "Move T-1?", note: "The tracker may notify the people on this task.", problem: "HTTP 500", actions: [button("ok", { label: "Move" }, t), null] }, t) as Node;
    expect(texts(node)).toEqual(["Move T-1?", "The tracker may notify the people on this task.", "HTTP 500", "Move"]);
    expect(own(node, "border_color")).toEqual([["t.accent59"]]);
    expect(own(confirmCard("r", { title: "No", tone: "blocked" }, t) as Node, "bg")).toEqual([["t.blocked0F"]]);
  });

  test("a comment row shows who wrote it, when, and what", async () => {
    const { commentRow } = await import("../kit/kit.js");
    const node = commentRow("c", { avatar: avatar("Ana", { fill: "t.ansi4", letter: "t.foreground" }), who: "Ana", time: "2h ago", body: "Done" }, t) as Node;
    expect(texts(node)).toEqual(["A", "Ana", "2h ago", "Done"]);
  });

  test("a view card lights as a drop target and fades when it can't take one", () => {
    expect(own(viewCard("v", t, { lit: true }) as Node, "border_color")).toEqual([["t.accent"]]);
    expect(own(viewCard("v", t, { dim: true }) as Node, "opacity")).toEqual([[0.45]]);
    expect(own(viewCard("v", t) as Node, "opacity")).toEqual([]);
  });
});
