import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { generate } from "../scripts/generate-layout";
import { byKey, click, makeCx, type Node, own, svgs, texts } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";
import { makeHerdrHome } from "./herdr-home";

const { segment } = await import("../kit/kit.js");

const t = { foreground: "#FFFFFF", muted: "#A0A0A0" };

afterEach(removeTempDirs);

let tabs = "";

beforeAll(() => {
  const home = tempDir();
  makeHerdrHome(home);
  tabs = generate([], { home, version: "0.1.10", repo, bun: "/bin/bun" }).mods["nuoh-tabs"]?.["main.js"] ?? "";
});

type Panel = { hidden: boolean } | null;

function draw({ id = "files", label = "Files", icon = "file-text", panel = { hidden: false } as Panel, active = "changes", names = false } = {}) {
  const start = tabs.indexOf("    const panelButton = ");
  const source = tabs.slice(start, tabs.indexOf("\n    };\n", start) + "\n    };".length);
  const runs: [string, unknown][] = [];
  const run = (name: string, args: unknown) => runs.push([name, args]);
  const panelButton = new Function("panel", "body", "showPanelNames", "run", "t", "segment", `${source}\nreturn panelButton;`)(panel, { active }, names, run, t, segment);
  const button = panelButton(id, label, icon) as Node;
  return { button: byKey(button, `panel-${id}`), runs };
}

describe("the panel buttons", () => {
  test("Files, Changes, Graph and Ports pass the design system's icons, in that order", () => {
    const buttons = [...tabs.matchAll(/panelButton\("([a-z]+)", "([A-Za-z]+)", "([a-z-]+)"\)/g)].map((match) => match.slice(1));
    expect(buttons).toEqual([
      ["files", "Files", "file-text"],
      ["changes", "Changes", "git-compare"],
      ["graph", "Graph", "git-graph"],
      ["ports", "Ports", "radio"],
    ]);
  });

  test("each is a 28 px segment with its kit icon, alone while Panel names hides the names", () => {
    const { button } = draw({ id: "graph", label: "Graph", icon: "git-graph" });
    expect(svgs(button)).toEqual(["mods/kit/icons/git-graph.svg"]);
    expect(texts(button)).toEqual([]);
    expect(own(button, "h")).toEqual([[28]]);
    expect(own(button, "rounded")).toEqual([[8]]);
    expect(own(button, "px")).toEqual([[7]]);
  });

  test("names itself beside the icon while Panel names shows the names", () => {
    const { button } = draw({ names: true });
    expect(texts(button)).toEqual(["Files"]);
    expect(own(button, "px")).toEqual([[10]]);
    expect(own(button, "text_size")).toEqual([[12.5]]);
  });

  test("its tooltip names it either way", () => {
    expect(own(draw().button, "tooltip")).toEqual([["Files"]]);
    expect(own(draw({ names: true }).button, "tooltip")).toEqual([["Files"]]);
  });

  test("is lit while the panel shows it, and only then", () => {
    const lit = draw({ active: "files" }).button;
    expect(own(lit, "bg")).toEqual([[`${t.foreground}14`]]);
    expect(own(lit, "text_color")).toEqual([[t.foreground]]);
    for (const off of [draw({ active: "changes" }), draw({ active: "files", panel: { hidden: true } }), draw({ active: "files", panel: null })]) {
      expect(own(off.button, "bg")).toEqual([]);
      expect(own(off.button, "text_color")).toEqual([[t.muted]]);
    }
  });

  test("a click shows its panel, or hides the panel while it shows it", () => {
    const closed = draw({ panel: { hidden: true } });
    click(closed.button, makeCx());
    expect(closed.runs).toEqual([
      ["layout.select", { stack: "panel-body", child: "files" }],
      ["layout.show", { id: "panel" }],
    ]);
    const other = draw({ active: "changes" });
    click(other.button, makeCx());
    expect(other.runs[0]).toEqual(["layout.select", { stack: "panel-body", child: "files" }]);
    const shown = draw({ active: "files" });
    click(shown.button, makeCx());
    expect(shown.runs).toEqual([["layout.hide", { id: "panel" }]]);
  });

  test("keeps its press from dragging the window", () => {
    const { button } = draw();
    const cx = makeCx();
    for (const handler of button.handlers["down:left"] ?? []) handler({}, cx);
    expect(cx.stopped).toBe(1);
  });
});
