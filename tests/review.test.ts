import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { doneFile, notesIn, tabOf, markerFile, markerText, paneOf, parseMarker, reviewsFolder, waitingOn } from "../lib/review.js";
import { CHANGES, clearStale, NO_WINDOW, OUTSIDE, type ReviewIo, review, shownPath, USAGE, unifiedDiff, VIEWER } from "../scripts/review";
import { makeHomes, removeTempDirs, repo, tempDir } from "./helpers";

afterEach(removeTempDirs);

const APP = "/app";
const FOLDER = `${APP}/data/nuoh-markdown/reviews`;
const CWD = "/w/repo";
const FILE = "/w/repo/docs/plan.md";
const LISTING = {
  spaces: [
    {
      id: "sp1",
      tabs: [{ id: "tb1", terminals: [{ terminal: "t3", pane: "p3", sub_agents: [] }, { terminal: "t7", pane: "p7", sub_agents: [{ terminal: "t9", pane: null, sub_agents: [] }] }] }],
    },
  ],
};

type World = {
  env?: Record<string, string>;
  files?: Record<string, string>;
  alive?: number[];
  herdr?: (args: string[]) => { code: number; stdout: string; stderr: string } | undefined;
  onSleep?: (tick: number, files: Map<string, string>) => void;
};

function fakeIo(world: World = {}) {
  const files = new Map(Object.entries(world.files ?? { [FILE]: "# Plan\n\nOne\n" }));
  const out: string[] = [];
  const err: string[] = [];
  const calls: string[][] = [];
  const exits: (() => void)[] = [];
  const diffs: [string, string, string][] = [];
  let sleeps = 0;
  const io: ReviewIo = {
    env: (name) => (world.env ?? { HC_TERMINAL_ID: "t7" })[name],
    cwd: () => CWD,
    pid: 777,
    now: () => 1000,
    appHome: () => APP,
    read: (path) => files.get(path) ?? null,
    write: (path, text) => void files.set(path, text),
    remove: (path) => void files.delete(path),
    list: (folder) => [...files.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => path.slice(folder.length + 1)),
    makeFolder: () => {},
    alive: (pid) => (world.alive ?? []).includes(pid),
    herdr: async (args) => {
      calls.push(args);
      return world.herdr?.(args) ?? (args[0] === "ls" ? { code: 0, stdout: JSON.stringify(LISTING), stderr: "" } : { code: 0, stdout: '{"pane":"p9"}', stderr: "" });
    },
    diff: (before, path, label) => {
      diffs.push([before, path, label]);
      return "--- a/docs/plan.md\n+++ b/docs/plan.md\n";
    },
    top: (folder) => (folder.startsWith(CWD) ? CWD : null),
    sleep: async () => {
      sleeps += 1;
      world.onSleep?.(sleeps, files);
    },
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    onExit: (run) => void exits.push(run),
  };
  return { io, files, out, err, calls, exits, diffs, sleeps: () => sleeps };
}

const doneAt = (tick: number, change?: string | null) => (now: number, files: Map<string, string>) => {
  if (now !== tick) return;
  if (change === null) files.delete(FILE);
  else if (change !== undefined) files.set(FILE, change);
  files.set(doneFile(FOLDER, "777"), '{"at":2}\n');
};

describe("the review's files", () => {
  test("reviews live in the viewer's own data folder, one marker and one done file per script", () => {
    expect(reviewsFolder("/app/", "nuoh-markdown")).toBe(FOLDER);
    expect(markerFile(FOLDER, "12")).toBe(`${FOLDER}/12.json`);
    expect(doneFile(FOLDER, "12")).toBe(`${FOLDER}/12.done`);
    expect(JSON.parse(markerText({ file: FILE, pid: 12, at: 5 }))).toEqual({ file: FILE, pid: 12, at: 5 });
  });

  test("a marker names an absolute file, and anything else is skipped", () => {
    expect(parseMarker("12.json", markerText({ file: FILE, pid: 12, at: 5 }))).toEqual({ id: "12", file: FILE, pid: 12, at: 5 });
    expect(parseMarker("12.done", "{}")).toBeNull();
    expect(parseMarker("12.json", '{"file":"docs/plan.md"}')).toBeNull();
    expect(parseMarker("12.json", "not json")).toBeNull();
    expect(parseMarker("../12.json", markerText({ file: FILE, pid: 12, at: 5 }))).toBeNull();
  });

  test("a viewer offers Done for the reviews of its own file it hasn't answered", () => {
    const markers = [
      { id: "1", file: FILE, pid: 1, at: 1 },
      { id: "2", file: "/other.md", pid: 2, at: 1 },
      { id: "3", file: FILE, pid: 3, at: 1 },
    ];
    expect(waitingOn(markers, FILE, new Set(["3"])).map((marker) => marker.id)).toEqual(["1"]);
  });

  test("the script's pane is its terminal's, or the pane of the agent that started it", () => {
    expect(paneOf(LISTING, "t7")).toBe("p7");
    expect(paneOf(LISTING, "t9")).toBe("p7");
    expect(paneOf(LISTING, "t42")).toBeNull();
    expect(paneOf(null, "t7")).toBeNull();
  });

  test("a path inside the folder shows relative, any other absolute", () => {
    expect(shownPath(FILE, CWD)).toBe("docs/plan.md");
    expect(shownPath("/elsewhere/plan.md", CWD)).toBe("/elsewhere/plan.md");
  });
});

describe("bun run review", () => {
  test("outside Herdr it says to ask in the chat and exits 2, touching nothing", async () => {
    const { io, err, calls, files } = fakeIo({ env: {} });
    expect(await review(["docs/plan.md"], io)).toBe(2);
    expect(err).toEqual([OUTSIDE]);
    expect(calls).toEqual([]);
    expect([...files.keys()]).toEqual([FILE]);
  });

  test("it takes one file, and --help prints how", async () => {
    const none = fakeIo();
    expect(await review([], none.io)).toBe(1);
    expect(none.err).toEqual([USAGE]);
    const help = fakeIo();
    expect(await review(["--help"], help.io)).toBe(0);
    expect(help.out).toEqual([USAGE]);
  });

  test("a file that isn't there is an error", async () => {
    const { io, err } = fakeIo({ files: {} });
    expect(await review(["docs/plan.md"], io)).toBe(1);
    expect(err).toEqual(["review: no file at docs/plan.md"]);
  });

  test("it marks that it waits and opens the file in a viewer beside its own pane", async () => {
    const { io, calls, files } = fakeIo();
    const marked: string[] = [];
    io.sleep = async () => {
      marked.push(files.get(markerFile(FOLDER, "777")) ?? "");
      files.set(doneFile(FOLDER, "777"), "{}");
    };
    await review(["docs/plan.md"], io);
    expect(calls).toEqual([["ls"], ["do", "pane.split", JSON.stringify({ direction: "right", pane: "p7", mod: VIEWER, props: { file: FILE } })]]);
    expect(VIEWER).toBe("nuoh-markdown");
    expect(JSON.parse(marked[0] as string)).toEqual({ file: FILE, pid: 777, at: 1000 });
  });

  test("without its pane in the window it splits the focused one", async () => {
    const { io, calls } = fakeIo({ env: { HC_TERMINAL_ID: "t42" }, onSleep: doneAt(1) });
    await review(["docs/plan.md"], io);
    expect(JSON.parse(calls[1]?.[2] as string)).toEqual({ direction: "right", mod: VIEWER, props: { file: FILE } });
  });

  test("it waits for Done, then prints the diff from the text it started with and exits", async () => {
    const { io, out, diffs, files, sleeps } = fakeIo({ onSleep: doneAt(3, "# Plan\n\nTwo\n") });
    expect(await review(["docs/plan.md"], io)).toBe(0);
    expect(sleeps()).toBe(3);
    expect(diffs).toEqual([["# Plan\n\nOne\n", FILE, "docs/plan.md"]]);
    expect(out).toEqual(["Review done: docs/plan.md changed.", "--- a/docs/plan.md\n+++ b/docs/plan.md"]);
    expect([...files.keys()]).toEqual([FILE]);
  });

  test("Done without a change says so", async () => {
    const { io, out, diffs } = fakeIo({ onSleep: doneAt(1) });
    expect(await review(["docs/plan.md"], io)).toBe(0);
    expect(out).toEqual(["Review done: no changes to docs/plan.md."]);
    expect(diffs).toEqual([]);
  });

  test("a file deleted during the review says so and exits 1", async () => {
    const { io, out } = fakeIo({ onSleep: doneAt(1, null) });
    expect(await review(["docs/plan.md"], io)).toBe(1);
    expect(out).toEqual(["Review done: docs/plan.md is gone."]);
  });

  test("a viewer that can't open says why and leaves no marker", async () => {
    const { io, err, files } = fakeIo({ herdr: (args) => (args[0] === "do" ? { code: 1, stdout: '{"error":"no window"}', stderr: "" } : undefined) });
    expect(await review(["docs/plan.md"], io)).toBe(1);
    expect(err).toEqual(["review: could not open the viewer: no window"]);
    expect([...files.keys()]).toEqual([FILE]);
  });

  test("a marker taken away cancels the review", async () => {
    const { io, err } = fakeIo({ onSleep: (tick, files) => tick === 2 && files.delete(markerFile(FOLDER, "777")) });
    expect(await review(["docs/plan.md"], io)).toBe(3);
    expect(err.at(-1)).toBe("review: the review was cancelled");
  });

  test("leaving early takes its marker away", async () => {
    const { io, exits, files } = fakeIo();
    let waited = false;
    io.sleep = async () => {
      waited = files.has(markerFile(FOLDER, "777"));
      exits[0]?.();
    };
    await review(["docs/plan.md"], io);
    expect(waited).toBe(true);
    expect(files.has(markerFile(FOLDER, "777"))).toBe(false);
  });

  test("markers of scripts that are gone, and done files nobody waits for, are cleared first", async () => {
    const files = {
      [FILE]: "# Plan\n",
      [markerFile(FOLDER, "10")]: markerText({ file: FILE, pid: 10, at: 1 }),
      [doneFile(FOLDER, "10")]: "{}",
      [markerFile(FOLDER, "11")]: markerText({ file: "/other.md", pid: 11, at: 1 }),
      [doneFile(FOLDER, "777")]: "{}",
      [`${FOLDER}/notes.txt`]: "kept",
    };
    const { io, files: after } = fakeIo({ files, alive: [11] });
    clearStale(FOLDER, io);
    expect([...after.keys()].sort()).toEqual([FILE, markerFile(FOLDER, "11"), `${FOLDER}/notes.txt`].sort());
  });

  test("the diff is diff -u with the path as its labels", () => {
    const folder = tempDir();
    const file = join(folder, "plan.md");
    writeFileSync(file, "# Plan\n\nTwo\n");
    const diff = unifiedDiff("# Plan\n\nOne\n", file, "docs/plan.md");
    expect(diff.split("\n").slice(0, 2)).toEqual(["--- a/docs/plan.md", "+++ b/docs/plan.md"]);
    expect(diff).toContain("-One\n+Two");
    expect(readdirSync(folder)).toEqual(["plan.md"]);
  });
});

describe("bun run review --changes", () => {
  const CHANGES_FOLDER = `${APP}/data/${CHANGES}/reviews`;
  const showing = (layout: string) => (args: string[]) => (args[0] === "status" ? { code: 0, stdout: JSON.stringify({ layout }), stderr: "" } : undefined);
  const answered = (notes?: string) => (_tick: number, files: Map<string, string>) => void files.set(doneFile(CHANGES_FOLDER, "777"), JSON.stringify({ at: 2, ...(notes ? { notes } : {}) }));

  test("it leaves a marker with the repository and the tab that asks, and prints the notes at Done", async () => {
    const { io, out, files, calls } = fakeIo({ herdr: showing("nuoh"), files: {} });
    const marked: string[] = [];
    io.sleep = async () => {
      marked.push(files.get(markerFile(CHANGES_FOLDER, "777")) ?? "");
      answered("Review notes on feat/x: 1 note.")(1, files);
    };
    expect(await review(["--changes", "src"], io)).toBe(0);
    expect(JSON.parse(marked[0] as string)).toEqual({ file: CWD, pid: 777, at: 1000, tab: "tb1" });
    expect(parseMarker("777.json", marked[0] as string)?.tab).toBe("tb1");
    expect(out).toEqual(["Review notes on feat/x: 1 note."]);
    expect([...files.keys()]).toEqual([]);
    expect(calls).toEqual([["status"], ["ls"]]);
  });

  test("Done without notes says so, and a marker taken away cancels", async () => {
    const none = fakeIo({ herdr: showing("nuoh"), onSleep: answered() });
    expect(await review(["--changes"], none.io)).toBe(0);
    expect(none.out).toEqual(["Review done: no notes."]);
    const gone = fakeIo({ herdr: showing("nuoh"), onSleep: (_tick, files) => void files.delete(markerFile(CHANGES_FOLDER, "777")) });
    expect(await review(["--changes"], gone.io)).toBe(3);
  });

  test("another layout, no window, a folder outside a repository and a wrong call leave no marker", async () => {
    for (const herdr of [showing("main"), () => ({ code: 1, stdout: "", stderr: "no window" })]) {
      const { io, err, files } = fakeIo({ herdr, files: {} });
      expect(await review(["--changes"], io)).toBe(2);
      expect(err).toEqual([NO_WINDOW]);
      expect([...files.keys()]).toEqual([]);
    }
    const outside = fakeIo();
    expect(await review(["--changes", "/elsewhere"], outside.io)).toBe(1);
    expect(outside.err).toEqual(["review: /elsewhere isn't in a git repository"]);
    const wrong = fakeIo();
    expect(await review(["--changes", "a", "b"], wrong.io)).toBe(1);
    expect(wrong.err).toEqual([USAGE]);
  });

  test("the notes come from the done file, and anything else is none", () => {
    expect([notesIn('{"notes":"x"}'), notesIn('{"at":1}'), notesIn("broken")]).toEqual(["x", "", ""]);
    expect([tabOf(LISTING, "t9"), tabOf(LISTING, "t42")]).toEqual(["tb1", null]);
  });
});

describe("the script, run", () => {
  function setup() {
    const homes = makeHomes();
    const log = join(homes.base, "herdr.log");
    const env = { ...homes.env, PATH: `${join(repo, "tests/fixtures/fake-herdr-app")}:${homes.env.PATH}`, FAKE_HERDR_LOG: log, HC_TERMINAL_ID: "t7" };
    const file = join(homes.base, "plan.md");
    writeFileSync(file, "# Plan\n\nOne\n");
    return { homes, env, log, file, folder: join(homes.herdrApp, "data/nuoh-markdown/reviews") };
  }

  test("outside Herdr it exits 2", () => {
    const { env, file } = setup();
    const result = Bun.spawnSync([process.execPath, join(repo, "scripts/review.ts"), file], { cwd: repo, env: { ...env, HC_TERMINAL_ID: "" }, stdout: "pipe", stderr: "pipe" });
    expect(result.exitCode).toBe(2);
    expect(result.stderr.toString().trim()).toBe(OUTSIDE);
  });

  test("it opens the viewer through herdr-app, waits for Done and prints the diff", async () => {
    const { env, log, file, folder } = setup();
    const child = Bun.spawn([process.execPath, join(repo, "scripts/review.ts"), file], { cwd: repo, env, stdout: "pipe", stderr: "pipe" });
    let marker = "";
    for (let tries = 0; tries < 100 && !marker; tries++) {
      await Bun.sleep(50);
      marker = existsSync(folder) ? (readdirSync(folder).find((name) => name.endsWith(".json")) ?? "") : "";
    }
    expect(JSON.parse(readFileSync(join(folder, marker), "utf8")).file).toBe(file);
    writeFileSync(file, "# Plan\n\nTwo\n");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, marker.replace(/\.json$/, ".done")), "{}");
    expect(await child.exited).toBe(0);
    const stdout = await new Response(child.stdout).text();
    expect(stdout).toContain("Review done:");
    expect(stdout).toContain("-One\n+Two");
    expect(readdirSync(folder)).toEqual([]);
    expect(readFileSync(log, "utf8")).toContain(`do pane.split {"direction":"right","mod":"nuoh-markdown","props":{"file":"${file}"}}`);
  });
});
