import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { normalPath } from "../lib/paths.js";
import { doneFile, markerFile, markerText, notesIn, paneOf, parseMarker, REVIEW_POLL_MS, reviewsFolder, tabOf } from "../lib/review.js";
import { LAYOUT, PREFIX } from "../recipes/recipe";
import { herdrAppHome } from "./paths";

export const VIEWER = `${PREFIX}markdown`;
export const CHANGES = `${PREFIX}changes`;
export const USAGE = "usage: bun run review <file.md>\n       bun run review --changes [folder]";
export const NO_WINDOW = `review: the ${LAYOUT} layout isn't showing in a Herdr window; ask for the review in the chat instead`;
export const OUTSIDE = "review: not running inside Herdr; ask for the review in the chat instead";

type Result = { code: number; stdout: string; stderr: string };

export type ReviewIo = {
  env: (name: string) => string | undefined;
  cwd: () => string;
  pid: number;
  now: () => number;
  appHome: () => string;
  read: (path: string) => string | null;
  write: (path: string, text: string) => void;
  remove: (path: string) => void;
  list: (folder: string) => string[];
  makeFolder: (folder: string) => void;
  alive: (pid: number) => boolean;
  herdr: (args: string[]) => Promise<Result>;
  diff: (before: string, path: string, label: string) => string;
  top: (folder: string) => string | null;
  sleep: (ms: number) => Promise<void>;
  out: (text: string) => void;
  err: (text: string) => void;
  onExit: (run: () => void) => void;
};

export function shownPath(file: string, cwd: string): string {
  const inside = relative(cwd, file);
  return inside && !inside.startsWith("..") && !isAbsolute(inside) ? inside : file;
}

export function clearStale(folder: string, io: ReviewIo): void {
  const names = io.list(folder);
  const live = new Set<string>();
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const marker = parseMarker(name, io.read(join(folder, name)));
    if (marker?.pid != null && io.alive(marker.pid)) live.add(marker.id);
  }
  for (const name of names) {
    const id = name.replace(/\.(json|done)$/, "");
    if (id !== name && !live.has(id)) io.remove(join(folder, name));
  }
}

function errorOf(result: Result): string {
  try {
    const error = JSON.parse(result.stdout)?.error;
    if (typeof error === "string" && error) return error;
  } catch {}
  return result.stderr.trim() || result.stdout.trim() || `herdr-app exited with ${result.code}`;
}

export async function openViewer(file: string, io: ReviewIo): Promise<string | null> {
  const terminal = io.env("HC_TERMINAL_ID") ?? "";
  let pane: string | null = null;
  const listing = await io.herdr(["ls"]);
  if (listing.code === 0) {
    try {
      pane = paneOf(JSON.parse(listing.stdout), terminal);
    } catch {}
  }
  const args = { direction: "right", ...(pane ? { pane } : {}), mod: VIEWER, props: { file } };
  const result = await io.herdr(["do", "pane.split", JSON.stringify(args)]);
  return result.code === 0 ? null : errorOf(result);
}

function wait(viewer: string, file: string, tab: string | null, io: ReviewIo) {
  const folder = reviewsFolder(io.appHome(), viewer);
  io.makeFolder(folder);
  clearStale(folder, io);
  const id = String(io.pid);
  const marker = markerFile(folder, id);
  const done = doneFile(folder, id);
  io.remove(done);
  io.write(marker, markerText({ file, pid: io.pid, at: io.now(), tab: tab ?? undefined }));
  const cleanup = () => {
    io.remove(marker);
    io.remove(done);
  };
  io.onExit(cleanup);
  const answer = async (): Promise<string | null> => {
    for (;;) {
      const text = io.read(done);
      if (text != null) {
        cleanup();
        return text;
      }
      if (io.read(marker) == null) {
        cleanup();
        io.err("review: the review was cancelled");
        return null;
      }
      await io.sleep(REVIEW_POLL_MS);
    }
  };
  return { cleanup, answer };
}

function parsed(result: Result): Record<string, unknown> | null {
  try {
    return result.code === 0 ? JSON.parse(result.stdout) : null;
  } catch {
    return null;
  }
}

async function reviewChanges(args: string[], io: ReviewIo): Promise<number> {
  if (args.length > 1 || args[0]?.startsWith("-")) {
    io.err(USAGE);
    return 1;
  }
  const folder = resolve(io.cwd(), args[0] ?? ".");
  const root = io.top(folder);
  if (!root) {
    io.err(`review: ${folder} isn't in a git repository`);
    return 1;
  }
  const [status, listing] = await Promise.all([io.herdr(["status"]), io.herdr(["ls"])]);
  if (parsed(status)?.layout !== LAYOUT) {
    io.err(NO_WINDOW);
    return 2;
  }
  const { answer } = wait(CHANGES, root, tabOf(parsed(listing), io.env("HC_TERMINAL_ID")), io);
  io.err(`review: waiting for Done on ${root} in the Review tab`);
  const text = await answer();
  if (text == null) return 3;
  io.out(notesIn(text) || "Review done: no notes.");
  return 0;
}

export async function review(args: string[], io: ReviewIo): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  const changes = args.includes("--changes");
  if (!changes && args.length !== 1) {
    io.err(USAGE);
    return 1;
  }
  if (!io.env("HC_TERMINAL_ID")) {
    io.err(OUTSIDE);
    return 2;
  }
  if (changes) return reviewChanges(args.filter((arg) => arg !== "--changes"), io);
  const file = normalPath(resolve(io.cwd(), args[0] as string));
  const shown = shownPath(file, io.cwd());
  const before = io.read(file);
  if (before == null) {
    io.err(`review: no file at ${shown}`);
    return 1;
  }
  const { cleanup, answer } = wait(VIEWER, file, null, io);
  const failed = await openViewer(file, io);
  if (failed) {
    cleanup();
    io.err(`review: could not open the viewer: ${failed}`);
    return 1;
  }
  io.err(`review: waiting for Done on ${shown} in the Markdown viewer`);
  if ((await answer()) == null) return 3;
  const after = io.read(file);
  if (after == null) {
    io.out(`Review done: ${shown} is gone.`);
    return 1;
  }
  if (after === before) {
    io.out(`Review done: no changes to ${shown}.`);
    return 0;
  }
  io.out(`Review done: ${shown} changed.`);
  io.out(io.diff(before, file, shown).replace(/\n$/, ""));
  return 0;
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

export function unifiedDiff(before: string, path: string, label: string): string {
  const folder = mkdtempSync(join(tmpdir(), "nuoh-review-"));
  try {
    const old = join(folder, "before");
    writeFileSync(old, before);
    const name = label.replace(/^\/+/, "");
    const result = Bun.spawnSync(["diff", "-u", "--label", `a/${name}`, "--label", `b/${name}`, old, path], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    return result.stdout.toString();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export function localIo(): ReviewIo {
  return {
    env: (name) => process.env[name],
    cwd: () => process.cwd(),
    pid: process.pid,
    now: () => Date.now(),
    appHome: herdrAppHome,
    read: readText,
    write: (path, text) => writeFileSync(path, text),
    remove: (path) => rmSync(path, { force: true }),
    list: (folder) => {
      try {
        return readdirSync(folder);
      } catch {
        return [];
      }
    },
    makeFolder: (folder) => mkdirSync(folder, { recursive: true }),
    alive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "EPERM";
      }
    },
    herdr: async (args) => {
      try {
        const result = Bun.spawnSync(["herdr-app", ...args], { stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 15000 });
        return { code: result.exitCode ?? 1, stdout: result.stdout.toString(), stderr: result.stderr.toString() };
      } catch (error) {
        return { code: 127, stdout: "", stderr: (error as Error).message };
      }
    },
    diff: unifiedDiff,
    top: (folder) => {
      try {
        const result = Bun.spawnSync(["git", "-C", folder, "rev-parse", "--show-toplevel"], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
        return result.exitCode === 0 ? result.stdout.toString().trim() || null : null;
      } catch {
        return null;
      }
    },
    sleep: (ms) => Bun.sleep(ms),
    out: (text) => console.log(text),
    err: (text) => console.error(text),
    onExit: (run) => {
      process.on("exit", run);
      for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const) {
        process.on(signal, () => {
          run();
          process.exit(code);
        });
      }
    },
  };
}

if (import.meta.main) process.exit(await review(process.argv.slice(2), localIo()));
