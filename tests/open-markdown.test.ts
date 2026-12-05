import { beforeEach, describe, expect, test } from "bun:test";
import { herdr } from "./app-mocks";

const { openMarkdown, viewerIn } = await import("../lib/open-markdown.js");

type Pane = { pane: string; tab: string; mod?: string; zoomed?: boolean };

let list: Pane[];
let tab: string | null;
let ran: [string, unknown][];
let shared: Record<string, any>;

beforeEach(() => {
  list = [
    { pane: "p1", tab: "t1" },
    { pane: "p2", tab: "t2" },
  ];
  tab = "t1";
  ran = [];
  shared = {};
  Object.assign(herdr, {
    panes: () => list,
    focused: () => (tab ? { tab, pane: "p1" } : null),
    run: (name: string, args?: unknown) => ran.push([name, args]),
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

describe("opening a Markdown file", () => {
  test("without a viewer in the tab it splits the given pane to the right", () => {
    expect(openMarkdown("/w/a.md", { pane: "p1" })).toBe("split");
    expect(ran).toEqual([["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/a.md" } }]]);
  });

  test("without a pane it splits the focused one", () => {
    openMarkdown("/w/a.md");
    expect(ran).toEqual([["pane.split", { direction: "right", mod: "markdown", props: { file: "/w/a.md" } }]]);
  });

  test("a viewer already in the shown tab takes the file", () => {
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    expect(openMarkdown("/w/b.md", { pane: "p1" })).toBe("shown");
    expect(ran).toEqual([["markdown.show", undefined]]);
    expect(shared["markdown.request"]).toMatchObject({ file: "/w/b.md", tab: "t1" });
  });

  test("a line goes with the file, to a new viewer's props or the shown viewer's request", () => {
    openMarkdown("/w/a.md", { pane: "p1", line: 12 });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/a.md", line: 12 } }]);
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    openMarkdown("/w/b.md", { pane: "p1", line: 7 });
    expect(shared["markdown.request"]).toMatchObject({ file: "/w/b.md", line: 7 });
  });

  test("an anchor goes with the file the same way, and an empty one stays home", () => {
    openMarkdown("/w/a.md", { pane: "p1", anchor: "decisions" });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/a.md", anchor: "decisions" } }]);
    openMarkdown("/w/a.md", { pane: "p1", anchor: " " });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/a.md" } }]);
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    openMarkdown("/w/b.md", { pane: "p1", anchor: "steps" });
    expect(shared["markdown.request"]).toMatchObject({ file: "/w/b.md", anchor: "steps" });
  });

  test("a file on another machine names it, in the props and the request, and this computer names none", () => {
    openMarkdown("/home/me/a.md", { pane: "p1", on: "vps", line: 3 });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/home/me/a.md", on: "vps", line: 3 } }]);
    openMarkdown("/w/a.md", { pane: "p1", on: null });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/a.md" } }]);
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    openMarkdown("/home/me/b.md", { pane: "p1", on: "vps" });
    expect(shared["markdown.request"]).toMatchObject({ file: "/home/me/b.md", on: "vps" });
  });

  test("a path written with ./ or ../ goes as the plain path, so a viewer showing the file knows it", () => {
    openMarkdown("/w/app/./notes.md", { pane: "p1", line: 40 });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", pane: "p1", mod: "markdown", props: { file: "/w/app/notes.md", line: 40 } }]);
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    openMarkdown("/w/app/docs/../notes.md", { pane: "p1", line: 12 });
    expect(shared["markdown.request"]).toMatchObject({ file: "/w/app/notes.md", line: 12 });
  });

  test("a line that isn't a positive whole number is left out", () => {
    for (const line of [0, -3, 2.5, "12", null]) openMarkdown("/w/a.md", { pane: "p1", line });
    for (const [, args] of ran) expect((args as { props: Record<string, unknown> }).props).toEqual({ file: "/w/a.md" });
  });

  test("each request is told apart from the one before", () => {
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    openMarkdown("/w/b.md");
    const first = shared["markdown.request"].at;
    openMarkdown("/w/b.md");
    expect(shared["markdown.request"].at).not.toBe(first);
  });

  test("a viewer in another tab is left alone", () => {
    list.push({ pane: "p3", tab: "t2", mod: "markdown" });
    expect(openMarkdown("/w/b.md", { pane: "p1" })).toBe("split");
  });

  test("a viewer hidden behind a zoomed pane is left alone", () => {
    list[0].zoomed = true;
    list.push({ pane: "p3", tab: "t1", mod: "markdown" });
    expect(viewerIn("t1", list)).toBeNull();
    list[0].zoomed = false;
    list[2].zoomed = true;
    expect(viewerIn("t1", list)?.pane).toBe("p3");
  });
});
