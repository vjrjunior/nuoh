import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flush, herdr } from "./app-mocks";
import { removeTempDirs, repo, tempDir } from "./helpers";

const plain = await import("../lib/open-file.js");
const { editorArgv } = plain;

async function configured(name: string, argv: string[]) {
  const dir = tempDir();
  for (const file of ["open-canvas.js", "open-markdown.js", "paths.js"]) writeFileSync(join(dir, file), readFileSync(join(repo, "lib", file), "utf8"));
  writeFileSync(join(dir, "open-file.js"), readFileSync(join(repo, "lib/open-file.js"), "utf8").replace("const EDITOR = null;", `const EDITOR = ${JSON.stringify({ name, argv })};`));
  return (await import(join(dir, "open-file.js"))) as typeof plain;
}

afterEach(removeTempDirs);

let execs: [string, string[]][];
let ran: [string, unknown][];
let shared: Record<string, any>;
let notices: Record<string, unknown>[];
let starts: boolean;

beforeEach(() => {
  execs = [];
  ran = [];
  shared = {};
  notices = [];
  starts = true;
  Object.assign(herdr, {
    exec: async (command: string, args: string[]) => {
      execs.push([command, args]);
      if (!starts) throw new Error("not found");
      return { code: 0, stdout: "", stderr: "" };
    },
    run: (name: string, args?: unknown) => ran.push([name, args]),
    notify: (notice: Record<string, unknown>) => notices.push(notice),
    panes: () => [],
    focused: () => null,
    setShared: (key: string, value: unknown) => {
      shared[key] = value;
    },
  });
});

describe("how an editor takes a line", () => {
  test("zed and subl read it after the path", () => {
    expect(editorArgv(["zed"], "/w/a.ts", { line: 42, column: 7 })).toEqual(["zed", "/w/a.ts:42:7"]);
    expect(editorArgv(["/opt/bin/subl", "-n"], "/w/a.ts", { line: 42 })).toEqual(["/opt/bin/subl", "-n", "/w/a.ts:42"]);
  });

  test("code, cursor and windsurf take it with -g", () => {
    for (const name of ["code", "cursor", "windsurf"]) expect(editorArgv([name], "/w/a.ts", { line: 42, column: 7 })).toEqual([name, "-g", "/w/a.ts:42:7"]);
  });

  test("any other editor, or no line, gets the path alone", () => {
    expect(editorArgv(["open", "-a", "Zed"], "/w/a.ts", { line: 42 })).toEqual(["open", "-a", "Zed", "/w/a.ts"]);
    expect(editorArgv(["zed"], "/w/a.ts", { line: null, column: 7 })).toEqual(["zed", "/w/a.ts"]);
    expect(editorArgv(["code"], "/w/a.ts")).toEqual(["code", "/w/a.ts"]);
  });
});

describe("where a file opens", () => {
  const at = (relative: string, on: string | null = null) => ({ root: "/w", cwd: "/w/src", relative, on });

  test("text opens in the configured editor at its line", async () => {
    const { openFile } = await configured("Zed", ["zed"]);
    openFile(at("src/a.ts"), { line: 4, column: 2 });
    expect(execs).toEqual([["zed", ["/w/src/a.ts:4:2"]]]);
    expect(ran).toEqual([]);
  });

  test("an editor that doesn't start says so", async () => {
    const { openInEditor } = await configured("Zed", ["zed"]);
    starts = false;
    openInEditor("/w/a.ts", {});
    await flush();
    expect(notices).toEqual([{ title: "Couldn't open Zed", body: "zed didn't start", level: "error" }]);
  });

  test("without an editor, text opens in the Files panel", () => {
    plain.openFile(at("src/a.ts"), { line: 4 });
    expect(execs).toEqual([]);
    expect(shared["files.request"]).toMatchObject({ cwd: "/w/src", on: null, path: "src/a.ts", line: 4 });
    expect(ran.map(([name]) => name)).toEqual(["layout.select", "layout.show"]);
  });

  test("a file on another machine opens in the Files panel, editor or not", async () => {
    const { openFile } = await configured("Zed", ["zed"]);
    openFile(at("logo.png", "vps"));
    expect(execs).toEqual([]);
    expect(shared["files.request"]).toMatchObject({ on: "vps", path: "logo.png", line: null });
  });

  test("Markdown opens in the viewer, boards in the Canvas view, pictures and documents in their app", () => {
    plain.openFile(at("docs/a.md", "vps"), { line: 9 });
    expect(ran.at(-1)).toEqual(["pane.split", { direction: "right", mod: "markdown", props: { file: "/w/docs/a.md", on: "vps", line: 9 } }]);
    plain.openFile(at("flow.canvas"));
    expect(shared["canvas.request"]).toMatchObject({ file: "/w/flow.canvas" });
    plain.openFile(at("spec.pdf"));
    expect(execs).toEqual([["open", ["/w/spec.pdf"]]]);
  });
});
