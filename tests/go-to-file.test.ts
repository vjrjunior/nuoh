import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listFor, PLACES, RECENTS, recentIn, remember, SHOWN } from "../mods/go-to-file/logic.js";
import { herdr } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";

type Click = { link: Record<string, unknown>; source: Record<string, unknown> };

async function handler(editor: { name: string; argv: string[] } | null) {
  const dir = tempDir();
  for (const file of ["open-canvas.js", "open-markdown.js", "paths.js"]) writeFileSync(join(dir, file), readFileSync(join(repo, "lib", file), "utf8"));
  writeFileSync(join(dir, "open-file.js"), readFileSync(join(repo, "lib/open-file.js"), "utf8").replace("const EDITOR = null;", `const EDITOR = ${JSON.stringify(editor)};`));
  writeFileSync(join(dir, "link.js"), readFileSync(join(repo, "mods/go-to-file/link.js"), "utf8").replaceAll("../../lib/", "./"));
  return (await import(join(dir, "link.js"))).handleLink as (click: Click) => Promise<string>;
}

let execs: [string, string[]][];
let isFile: boolean;

afterEach(removeTempDirs);

beforeEach(() => {
  execs = [];
  isFile = true;
  herdr.exec = (async (command: string, args: string[]) => {
    execs.push([command, args]);
    return { code: command === "test" && !isFile ? 1 : 0, stdout: "", stderr: "" };
  }) as never;
});

describe("files opened lately", () => {
  test("the last one opened comes first, once, and the oldest leave", () => {
    let all = {};
    for (let index = 0; index < RECENTS + 2; index++) all = remember(all, "here", `f${index}`);
    all = remember(all, "here", "f10");
    const list = (all as Record<string, string[]>).here;
    expect(list).toHaveLength(RECENTS);
    expect(list.slice(0, 2)).toEqual(["f10", `f${RECENTS + 1}`]);
    expect(list.filter((path) => path === "f10")).toHaveLength(1);
  });

  test("each place keeps its own, and the place used longest ago leaves", () => {
    let all: Record<string, string[]> = {};
    for (let index = 0; index < PLACES; index++) all = remember(all, `p${index}`, "a");
    all = remember(all, "p0", "b");
    all = remember(all, "new", "a");
    expect(all.p0).toEqual(["b", "a"]);
    expect(all.p1).toBeUndefined();
    expect(Object.keys(all)).toHaveLength(PLACES);
  });

  test("a file that is gone isn't listed", () => {
    expect(recentIn({ here: ["gone.ts", "a.ts"] }, "here", ["a.ts", "b.ts"])).toEqual(["a.ts"]);
    expect(recentIn(undefined, "here", ["a.ts"])).toEqual([]);
  });
});

describe("what the list shows", () => {
  const files = ["src/app.ts", "src/app-shell.ts", "tests/app.test.ts", "README.md"];

  test("nothing typed shows the files opened lately, and a line alone still does", () => {
    expect(listFor(files, ["README.md"], "")).toMatchObject({ paths: ["README.md"], recent: true });
    expect(listFor(files, ["README.md"], ":12")).toMatchObject({ paths: ["README.md"], recent: true, line: 12 });
  });

  test("files opened lately that hold the text come before the others, once each", () => {
    expect(listFor(files, ["README.md", "tests/app.test.ts"], "app:7:2")).toEqual({
      paths: ["tests/app.test.ts", "src/app.ts", "src/app-shell.ts"],
      recent: false,
      line: 7,
      column: 2,
    });
  });

  test("the list stops at its limit", () => {
    expect(listFor(Array.from({ length: SHOWN * 2 }, (_, index) => `a${index}.ts`), ["a3.ts"], "a").paths).toHaveLength(SHOWN);
  });
});

describe("a Cmd-click on a path", () => {
  const source = { pane: "p1", machine: null };
  const link = { kind: "file", raw: "src/app.ts:42:7", path: "/w/src/app.ts", line: 42, column: 7 };
  const zed = { name: "Zed", argv: ["zed"] };

  test("opens a file in the editor at its line and column", async () => {
    expect(await (await handler(zed))({ link, source })).toBe("handled");
    expect(execs).toEqual([
      ["test", ["-f", "/w/src/app.ts"]],
      ["zed", ["/w/src/app.ts:42:7"]],
    ]);
  });

  test("passes on a folder or a missing file", async () => {
    isFile = false;
    expect(await (await handler(zed))({ link, source })).toBe("pass");
    expect(execs).toHaveLength(1);
  });

  test("passes on a web link, a path elsewhere, Markdown, boards, pictures and documents", async () => {
    const handle = await handler(zed);
    expect(await handle({ link: { kind: "url", raw: "https://x.dev/a.ts" }, source })).toBe("pass");
    expect(await handle({ link: { ...link, path: null }, source: { ...source, machine: "vps" } })).toBe("pass");
    for (const path of ["/w/a.md", "/w/a.canvas", "/w/a.png", "/w/a.pdf"]) expect(await handle({ link: { ...link, path }, source })).toBe("pass");
    expect(execs).toEqual([]);
  });

  test("passes on everything without an editor", async () => {
    expect(await (await handler(null))({ link, source })).toBe("pass");
    expect(execs).toEqual([]);
  });
});
