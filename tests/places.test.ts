import { describe, expect, test } from "bun:test";
import {
  INDEX,
  browseRows,
  filterSections,
  foldersToAsk,
  freshRequest,
  indexFresh,
  INDEX_MS,
  intoFolder,
  isTemp,
  newSpaceSections,
  parseFolders,
  parseRepos,
  readRecent,
  REQUEST_MS,
  searchIndex,
  spaceSections,
  tabArgs,
  typedPath,
  upFolder,
} from "../mods/places/logic.js";

const HOME = "/Users/me";
const space = (id: string, name: string, tabs: string[], over = {}) => ({ id, name, folder: "/made", machine: null, tabs: tabs.map((tab) => ({ id: tab })), ...over });

describe("what New space suggests", () => {
  const spaces = [space("s1", "Breez", ["a"]), space("s2", "nuoh", ["b"]), space("s3", "vps", ["c"], { machine: "vps" }), space("s4", "same", ["d"])];
  const panes = [
    { tab: "a", cwd: "/Users/me/breez-brain-worktrees/x" },
    { tab: "b", cwd: "/Users/me/code/nuoh" },
    { tab: "c", cwd: "/srv/app" },
    { tab: "d", cwd: "/Users/me/code/nuoh" },
  ];
  const places = { s1: "/Users/me/breez-brain" };

  test("the spaces' folders, the focused one first, then their main checkouts, then the recent ones, each once", () => {
    const repos = new Map([
      ["/Users/me/breez-brain", "/Users/me/breez-brain"],
      ["/Users/me/code/nuoh", "/Users/me/code/nuoh-main"],
    ]);
    const sections = newSpaceSections({ spaces, panes, places, focused: "s2", repos, recent: ["/Users/me/code/nuoh", "/Users/me/old"], home: HOME });
    expect(sections.map((one) => [one.title, one.rows.map((row) => [row.name, row.where, row.tag])])).toEqual([
      [
        "Spaces",
        [
          ["nuoh", "~/code/nuoh", null],
          ["breez-brain", "~/breez-brain", "Breez"],
        ],
      ],
      ["Repositories", [["nuoh-main", "~/code/nuoh-main", "main checkout"]]],
      ["Recent", [["old", "~/old", "recent"]]],
    ]);
  });

  test("on another machine, only that machine's spaces", () => {
    const sections = newSpaceSections({ spaces, panes, places, machine: "vps", home: "/home/v" });
    expect(sections.map((one) => one.rows.map((row) => row.path))).toEqual([["/srv/app"]]);
  });

  test("Change directory shows where the space is now, its terminals' folders and the main checkout", () => {
    const withTwo = [...panes, { tab: "a", cwd: "/Users/me/elsewhere" }];
    const repos = new Map([["/Users/me/breez-brain-worktrees/x", "/Users/me/breez-brain"]]);
    const sections = spaceSections({ space: spaces[0], panes: withTwo, places: { s1: "/Users/me/old" }, repos, home: HOME });
    expect(sections.map((one) => [one.title, one.rows.map((row) => [row.where, Boolean(row.now)])])).toEqual([
      ["Now", [["~/old", true]]],
      [
        "Terminals",
        [
          ["~/breez-brain-worktrees/x", false],
          ["~/elsewhere", false],
        ],
      ],
      ["Repository", [["~/breez-brain", false]]],
    ]);
    expect(foldersToAsk(sections)).toEqual(["/Users/me/old", "/Users/me/breez-brain-worktrees/x", "/Users/me/elsewhere", "/Users/me/breez-brain"]);
  });
});

describe("what git and the shell print", () => {
  test("a repository's main checkout is the folder of its common .git; a bare one has none", () => {
    expect(parseRepos("/a/wt\t/a/main/.git\n/b\t/srv/b.git\n\n")).toEqual(new Map([["/a/wt", "/a/main"]]));
  });

  test("recent folders come from view.json, once each, without the system's temporary folders", () => {
    const view = JSON.stringify({ recent: [{ folder: "/Users/me/a" }, { folder: "/tmp" }, { folder: "/private/tmp/x/y" }, { folder: "/Users/me/a" }, { folder: "rel" }, {}] });
    expect(readRecent(view)).toEqual(["/Users/me/a"]);
    expect(readRecent("{ not json")).toEqual([]);
    expect(isTemp("/private/var/folders/x")).toBe(true);
    expect(isTemp("/Users/me/tmp")).toBe(false);
  });

  test("folder lists keep only absolute paths", () => {
    expect(parseFolders("/a\n\n  /b  \nfind: x\n")).toEqual(["/a", "/b"]);
  });

  test("the index skips hidden and tool folders, four levels down", () => {
    expect(INDEX).toContain("-maxdepth 4");
    expect(INDEX).toContain("-name '.*' -o -name 'node_modules'");
    expect(INDEX).toContain("-prune -o -type d -print");
  });
});

describe("typing", () => {
  test("a path lists the folder up to its last slash, filtered by what follows", () => {
    expect(typedPath("~/orb", HOME)).toEqual({ dir: HOME, prefix: "orb", path: "/Users/me/orb" });
    expect(typedPath("~", HOME)).toEqual({ dir: HOME, prefix: "", path: "/Users/me/" });
    expect(typedPath("/", HOME)).toEqual({ dir: "/", prefix: "", path: "/" });
    expect(typedPath("/Users/me/code/", HOME)).toEqual({ dir: "/Users/me/code", prefix: "", path: "/Users/me/code/" });
    expect(typedPath("breez", HOME)).toBeNull();
  });

  test("a folder's rows: itself first while nothing follows the slash, then what starts with the typed name", () => {
    const listed = ["/Users/me/code/Nuoh", "/Users/me/code/other", "/Users/me/code/nuoh-old"];
    expect(browseRows(typedPath("~/code/nu", HOME)!, listed, HOME).map((row) => row.name)).toEqual(["Nuoh", "nuoh-old"]);
    expect(browseRows(typedPath("~/code/", HOME)!, listed, HOME).map((row) => [row.name, row.tag])).toEqual([
      ["code", "this folder"],
      ["Nuoh", null],
      ["other", null],
      ["nuoh-old", null],
    ]);
  });

  test("Tab goes into a folder and Shift-Tab back up", () => {
    expect(intoFolder("/Users/me/code", HOME)).toBe("~/code/");
    expect(upFolder("~/code/nu", HOME)).toBe("~/code/");
    expect(upFolder("~/code/", HOME)).toBe("~/");
    expect(upFolder("words", HOME)).toBeNull();
  });

  test("words keep the suggestions they all match", () => {
    const sections = [{ title: "Spaces", rows: [{ path: "/a/breez", name: "breez", where: "/a/breez", tag: "Breez" }, { path: "/a/nuoh", name: "nuoh", where: "/a/nuoh", tag: null }] }];
    expect(filterSections(sections, "BRE a").map((one) => one.rows.map((row) => row.name))).toEqual([["breez"]]);
    expect(filterSections(sections, "zzz")).toEqual([]);
    expect(filterSections(sections, "  ")).toBe(sections);
  });

  test("words search the index, a match in the folder's own name first, then the shorter path", () => {
    const index = ["/Users/me/x/nuoh-docs", "/Users/me/code/nuoh", "/Users/me/nuoh/src", "/Users/me/code/nuoh/deep/nuohx", "/Users/me/other"];
    expect(searchIndex(index, "nuoh", HOME).map((row) => row.where)).toEqual(["~/code/nuoh", "~/x/nuoh-docs", "~/code/nuoh/deep/nuohx", "~/nuoh/src"]);
    expect(searchIndex(index, "nuoh code", HOME, { except: ["/Users/me/code/nuoh"] }).map((row) => row.where)).toEqual(["~/code/nuoh/deep/nuohx"]);
    expect(searchIndex(index, "", HOME)).toEqual([]);
    expect(searchIndex(index, "o", HOME, { limit: 2 })).toHaveLength(2);
  });

  test("an index is read again after ten minutes", () => {
    expect(indexFresh({ at: 0, folders: [] }, INDEX_MS - 1)).toBe(true);
    expect(indexFresh({ at: 0, folders: [] }, INDEX_MS)).toBe(false);
    expect(indexFresh(undefined, 0)).toBe(false);
  });
});

describe("a new tab", () => {
  test("takes a request only once and only while fresh", () => {
    const request = { space: "s1", at: 100 };
    expect(freshRequest(request, null, 100 + REQUEST_MS)).toBe(request);
    expect(freshRequest(request, 100, 150)).toBeNull();
    expect(freshRequest(request, null, 101 + REQUEST_MS)).toBeNull();
    expect(freshRequest(null, null, 0)).toBeNull();
    expect(freshRequest({ space: "s1" }, null, 0)).toBeNull();
  });

  test("passes the folder, a name and an agent only when there are some", () => {
    expect(tabArgs({ space: "s1", folder: "/a", request: { name: "Claude", argv: ["claude"] } })).toEqual({ space: "s1", folder: "/a", name: "Claude", argv: ["claude"] });
    expect(tabArgs({ space: null, folder: null, request: { argv: [] } })).toEqual({});
  });
});

describe("on Windows", () => {
  const WIN_HOME = "C:\\Users\\me";

  test("a repository git names with slashes is the folder a terminal names with backslashes", () => {
    const repos = parseRepos("C:\\dev\\api\tC:/dev/api/.git\r\nC:\\wt\\x\tC:/dev/web/.git\r\n");
    expect([...repos]).toEqual([["C:\\dev\\api", "C:\\dev\\api"], ["C:\\wt\\x", "C:\\dev\\web"]]);
    const sections = newSpaceSections({ spaces: [space("s1", "api", ["a"])], panes: [{ tab: "a", cwd: "C:\\dev\\api" }], places: {}, repos, home: WIN_HOME });
    expect(sections.map((one) => one.title)).toEqual(["Spaces"]);
  });

  test("folders and recent spaces with a drive or a share count, the temporary ones don't", () => {
    expect(parseFolders("C:\\dev\r\nD:\\\r\n\\\\srv\\share\r\nnoise\r\n")).toEqual(["C:\\dev", "D:\\", "\\\\srv\\share"]);
    expect(readRecent(JSON.stringify({ recent: [{ folder: "C:\\dev" }, { folder: `${WIN_HOME}\\AppData\\Local\\Temp\\x` }] }))).toEqual(["C:\\dev"]);
  });

  test("a typed path lists its folder, with either slash, down to the drive", () => {
    expect(typedPath("C:\\dev\\ap", WIN_HOME)).toEqual({ dir: "C:\\dev", prefix: "ap", path: "C:\\dev\\ap" });
    expect(typedPath("C:/de", WIN_HOME)).toEqual({ dir: "C:\\", prefix: "de", path: "C:/de" });
    expect(typedPath("~", WIN_HOME)).toMatchObject({ dir: WIN_HOME, prefix: "" });
    expect(typedPath("~/dev/a", WIN_HOME)).toMatchObject({ dir: `${WIN_HOME}\\dev`, prefix: "a" });
    expect(intoFolder(`${WIN_HOME}\\dev`, WIN_HOME)).toBe("~\\dev\\");
    expect(upFolder("C:\\dev\\", WIN_HOME)).toBe("C:\\");
    expect(upFolder("C:\\", WIN_HOME)).toBe("C:\\");
  });

  test("a backslash elsewhere is part of a name", () => {
    expect(typedPath("/w/a\\b", HOME)).toEqual({ dir: "/w", prefix: "a\\b", path: "/w/a\\b" });
    expect(intoFolder("/w/a\\b", HOME)).toBe("/w/a\\b/");
  });
});
