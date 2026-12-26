import { describe, expect, test } from "bun:test";
import { ageOf, loadChanged, readChanged, saveChanged, track } from "../lib/agent-since.js";
import { checkoutOf, keepPlaces, parseWorktrees, placeOf, readPlaces, setPlace } from "../lib/checkouts.js";
import {
  claudeConfig,
  claudeFolder,
  claudeInFront,
  configFolder,
  configInArgv,
  configInEnv,
  findConfig,
  findTranscript,
  isShell,
  parseSession,
  projectSlug,
  quote,
  resumeCommand,
  sessionFile,
  sessionsFolder,
  shellInFront,
  transcriptFile,
  withConfig,
} from "../lib/claude.js";
import { envRead, ownFolder, readEnv, valueInArgv, valueInEnv, varFolder, withVar } from "../lib/environ.js";
import { inkOn, isLight, mixColor } from "../lib/ink.js";
import { findNode, isNarrow, sidebarPx } from "../lib/layout-tree.js";
import { connectSteps, isRebuilt, loginCommand, machineGroups, parseMachines, stopsOnLogout } from "../lib/machines.js";
import { expandHome, folderOf, isWinPath, MARKDOWN_FILE, nameOf, nativePath, normalPath, shortFolder } from "../lib/paths.js";
import { longAgo, shortAgo } from "../lib/time.js";
import { mostUrgent, RANK } from "../lib/urgency.js";

const SESSION_ID = "152ba1e2-45b7-4fc9-83c9-33b8dfdadf6e";
const space = (id: string, over = {}) => ({ id, tabs: [], folder: "", ...over });

describe("parseWorktrees", () => {
  test("no output gives no checkouts", () => {
    expect(parseWorktrees(undefined)).toEqual([]);
  });

  const list = [
    "worktree /r/app",
    "HEAD 111",
    "branch refs/heads/main",
    "",
    "worktree /w/app/one",
    "HEAD 222",
    "branch refs/heads/feature/one",
    "",
    "worktree /w/app/gone",
    "HEAD 333",
    "branch refs/heads/gone",
    "prunable gitdir file points to non-existent location",
    "",
    "worktree /w/My Projects/ação",
    "HEAD 444",
    "detached",
    "",
  ].join("\n");

  test("the main checkout comes first", () => {
    expect(parseWorktrees(list)[0]).toEqual({ path: "/r/app", branch: "main", main: true });
  });

  test("strips refs/heads/ and keeps slashes in branch names", () => {
    expect(parseWorktrees(list)[1]).toEqual({ path: "/w/app/one", branch: "feature/one", main: false });
  });

  test("skips prunable and bare entries", () => {
    expect(parseWorktrees(list).map((c) => c.path)).not.toContain("/w/app/gone");
    expect(parseWorktrees("worktree /r/bare.git\nbare\n\nworktree /w/one\nHEAD 1\nbranch refs/heads/one\n")).toEqual([
      { path: "/w/one", branch: "one", main: true },
    ]);
  });

  test("keeps spaces and accents, and a detached head has no branch", () => {
    expect(parseWorktrees(list).at(-1)).toEqual({ path: "/w/My Projects/ação", branch: null, main: false });
  });
});

describe("checkoutOf", () => {
  const checkouts = [
    { path: "/a/b", branch: "x", main: true },
    { path: "/a/b/nested", branch: "y", main: false },
  ];

  test("picks the deepest checkout", () => {
    expect(checkoutOf("/a/b/nested/src", checkouts)?.branch).toBe("y");
  });

  test("does not match a path that only shares a prefix", () => {
    expect(checkoutOf("/a/bc", checkouts)).toBeNull();
  });
});

describe("placeOf", () => {
  test("follows the first pane with a folder", () => {
    const panes = [
      { tab: "t", cwd: null },
      { tab: "t", cwd: "/live" },
    ];
    expect(placeOf(space("s", { folder: "/old", tabs: [{ id: "t" }] }) as never, panes as never)).toBe("/live");
  });

  test("falls back to the space's folder", () => {
    expect(placeOf(space("s", { folder: "/old" }) as never, [])).toBe("/old");
  });

  test("a kept folder wins over the terminals and Herdr's folder", () => {
    const panes = [{ tab: "t", cwd: "/live" }];
    expect(placeOf(space("s", { folder: "/old", tabs: [{ id: "t" }] }) as never, panes as never, { s: "/kept" })).toBe("/kept");
    expect(placeOf(space("s", { folder: "/old", tabs: [{ id: "t" }] }) as never, panes as never, { other: "/kept" })).toBe("/live");
  });
});

describe("keepPlaces", () => {
  const spaces = [space("a", { folder: "/made", tabs: [{ id: "ta" }] }), space("b", { folder: "/b", tabs: [{ id: "tb" }] }), space("c", { folder: "", tabs: [{ id: "tc" }] })];

  test("keeps where each space is once a terminal of it says, and a cd later moves nothing", () => {
    const first = keepPlaces(spaces as never, [{ tab: "ta", cwd: "/live/a" }] as never, undefined);
    expect(first).toEqual({ places: { a: "/live/a" }, changed: true });
    const later = keepPlaces(spaces as never, [{ tab: "ta", cwd: "/somewhere/else" }, { tab: "tc", cwd: "/live/c" }] as never, first.places);
    expect(later).toEqual({ places: { a: "/live/a", c: "/live/c" }, changed: true });
    expect(keepPlaces(spaces as never, [{ tab: "ta", cwd: "/elsewhere" }] as never, later.places).changed).toBe(false);
  });

  test("keeps every open space and only the last of the closed ones, so an empty list at start loses nothing recent", () => {
    const value = { gone1: "/1", gone2: "/2", gone3: "/3", a: "/a" };
    expect(keepPlaces([space("a")] as never, [], value, 2).places).toEqual({ gone2: "/2", gone3: "/3", a: "/a" });
    expect(keepPlaces([] as never, [], value, 10)).toEqual({ places: value, changed: false });
  });

  test("reads only paths, and a set folder goes last so it is kept longest", () => {
    expect(readPlaces({ a: "/a", b: 3, c: "", d: null })).toEqual({ a: "/a" });
    expect(readPlaces(["x"])).toEqual({});
    expect(Object.keys(setPlace({ a: "/a", b: "/b" }, "a", "/new"))).toEqual(["b", "a"]);
    expect(setPlace(undefined, "a", "/new")).toEqual({ a: "/new" });
  });
});

describe("parseSession", () => {
  test("reads the conversation and folder of a running Claude", () => {
    expect(parseSession('{"pid":5770,"sessionId":"abc-1","cwd":"/w/app","status":"busy"}')).toEqual({ session: "abc-1", cwd: "/w/app" });
    expect(parseSession('{"pid":5770,"sessionId":"abc-1","cwd":"/w/app","procStart":"Mon Nov  2 13:36:12 2026"}')?.procStart).toBe("Mon Nov  2 13:36:12 2026");
  });

  test("gives nothing for a missing or broken file", () => {
    expect(parseSession(null)).toBeNull();
    expect(parseSession("{")).toBeNull();
    expect(parseSession('{"cwd":"/w/app"}')).toBeNull();
  });
});

describe("what is in front of a terminal", () => {
  const shell = { pid: 10, foreground: { pid: 10, argv: ["-zsh"] } };
  const vite = { pid: 10, foreground: { pid: 12, argv: ["node", "vite"] } };

  test("Claude by its program, or by the app its terminal reports, in either shape", () => {
    expect(claudeInFront({ pid: 10, foreground: { pid: 11, argv: ["/opt/homebrew/bin/claude", "--resume", "x"] } })).toBe(true);
    expect(claudeInFront({ pid: 10, foreground: { pid: 11, argv: ["node", "/x/cli.js"] }, status: { app: "claude-code" } })).toBe(true);
    expect(claudeInFront({ pid: 10, foreground: { pid: 11, argv: ["node", "/x/cli.js"] }, app: "claude-code" })).toBe(true);
    expect(claudeInFront({ ...shell, app: "claude-code" })).toBe(false);
    expect(claudeInFront({ ...shell, status: { app: "claude-code" } })).toBe(false);
    expect(claudeInFront(vite)).toBe(false);
  });

  test("with nothing in front it is neither Claude nor a shell, and each caller decides what that means", () => {
    expect(claudeInFront({ pid: 10, app: "claude-code" })).toBe(false);
    expect(shellInFront({ pid: 10 })).toBe(false);
    expect(claudeInFront(null)).toBe(false);
  });

  test("a shell is in front only as the terminal's own process", () => {
    expect(shellInFront(shell)).toBe(true);
    expect(shellInFront({ pid: 10, foreground: { pid: 30, argv: ["bash"] } })).toBe(false);
    expect(shellInFront(vite)).toBe(false);
  });
});

describe("where a session's files are", () => {
  test("a running Claude's session file is named after its pid, in its config folder", () => {
    expect(claudeFolder(null, "/Users/me")).toBe("/Users/me/.claude");
    expect(claudeFolder("/Users/me/.claude-work", "/Users/me")).toBe("/Users/me/.claude-work");
    expect(sessionsFolder("/Users/me/.claude")).toBe("/Users/me/.claude/sessions");
    expect(sessionFile("/Users/me/.claude-work", 5770)).toBe("/Users/me/.claude-work/sessions/5770.json");
  });

  test("the transcript's folder is the project's slug, every other character a dash", () => {
    expect(projectSlug("/Users/me/Local Sites/app")).toBe("-Users-me-Local-Sites-app");
    expect(projectSlug("/Users/me/.herdr/worktrees/nuoh/feat-x")).toBe("-Users-me--herdr-worktrees-nuoh-feat-x");
    expect(transcriptFile("/Users/me/.claude", "/Users/me/app", "abc-1")).toBe("/Users/me/.claude/projects/-Users-me-app/abc-1.jsonl");
    expect(transcriptFile("/Users/me/.claude-work", "/Users/me/app", "abc-1")).toBe("/Users/me/.claude-work/projects/-Users-me-app/abc-1.jsonl");
  });

  test("a transcript is looked for in its own project first, then in every project", async () => {
    const files = (present: string[]) => {
      const asked: string[] = [];
      return {
        asked,
        exists: async (path: string) => (asked.push(path), present.includes(path)),
        readdir: async () => ["-a", "-w-app", "-b"],
      };
    };
    const own = files(["/h/.claude/projects/-w-app/s1.jsonl"]);
    expect(await findTranscript(own, "/h/.claude", "s1", "/w/app")).toBe("/h/.claude/projects/-w-app/s1.jsonl");
    expect(own.asked).toEqual(["/h/.claude/projects/-w-app/s1.jsonl"]);
    const moved = files(["/h/.claude/projects/-b/s1.jsonl"]);
    expect(await findTranscript(moved, "/h/.claude", "s1", "/w/app")).toBe("/h/.claude/projects/-b/s1.jsonl");
    expect(await findTranscript(files([]), "/h/.claude", "s1")).toBeNull();
    expect(await findTranscript(files(["/h/.claude-work/projects/-b/s1.jsonl"]), "/h/.claude-work", "s1", "/w/app")).toBe("/h/.claude-work/projects/-b/s1.jsonl");
    const failing = { exists: async () => false, readdir: async () => Promise.reject(new Error("no folder")) };
    await expect(findTranscript(failing, "/h/.claude", "s1")).rejects.toThrow("no folder");
  });
});

describe("a variable in a process's environment", () => {
  test("any variable is read by name from ps, from environ and from an argv", () => {
    expect(valueInEnv("codex PATH=/usr/bin CODEX_HOME=/Users/me/Codex Work TERM=x", "CODEX_HOME")).toBe("/Users/me/Codex Work");
    expect(valueInEnv("PATH=/usr/bin\0CODEX_HOME=/c\0", "CODEX_HOME")).toBe("/c");
    expect(valueInEnv("codex PATH=/usr/bin", "CODEX_HOME")).toBeNull();
    expect(valueInArgv(["env", "CODEX_HOME=/c", "codex"], "CODEX_HOME")).toBe("/c");
    expect(valueInArgv(["sh", "-c", "CODEX_HOME=/c codex"], "CODEX_HOME")).toBe("/c");
  });

  test("an environment counts as read only when it shows PATH", () => {
    expect(envRead("codex PATH=/usr/bin")).toBe(true);
    expect(envRead("PATH=/usr/bin\0")).toBe(true);
    expect(envRead("codex --model x")).toBe(false);
    expect(envRead(null)).toBe(false);
  });

  test("a folder of its own is absolute and isn't the standard one", () => {
    expect(ownFolder("~/.codex-work", "/Users/me", "/Users/me/.codex")).toBe("/Users/me/.codex-work");
    expect(ownFolder("/Users/me/.codex/", "/Users/me", "/Users/me/.codex")).toBeNull();
    expect(varFolder({ env: "codex PATH=/usr/bin", argv: ["env", "CODEX_HOME=/c", "codex"], name: "CODEX_HOME", home: "/Users/me", standard: "/Users/me/.codex" })).toBeNull();
    expect(varFolder({ env: null, argv: ["env", "CODEX_HOME=/c", "codex"], name: "CODEX_HOME", home: "/Users/me", standard: "/Users/me/.codex" })).toBe("/c");
  });

  test("the environment is read from Linux's environ, else from ps, and not for a pid it doesn't have", async () => {
    const io = { read: async () => Promise.reject(new Error("no /proc")), exec: async () => ({ code: 0, stdout: "x PATH=/usr/bin", stderr: "" }) };
    expect(await readEnv(io, 42)).toBe("x PATH=/usr/bin");
    expect(await readEnv({ ...io, read: async () => "PATH=/bin\0" }, 42)).toBe("PATH=/bin\0");
    expect(await readEnv({ ...io, exec: async () => ({ code: 1, stdout: "", stderr: "" }) }, 42)).toBeNull();
    expect(await readEnv(io, null)).toBeNull();
  });

  test("a program started with it gets it through env only when there is one", () => {
    expect(withVar(["codex", "fork"], "CODEX_HOME", "/c d")).toEqual(["env", "CODEX_HOME=/c d", "codex", "fork"]);
    expect(withVar(["codex"], "CODEX_HOME", null)).toEqual(["codex"]);
  });
});

describe("a Claude's config folder", () => {
  const HOME = "/Users/me";

  test("is the variable's folder, and none for the default one, so a resume doesn't set it", () => {
    expect(configFolder("/Users/me/.claude-work", HOME)).toBe("/Users/me/.claude-work");
    expect(configFolder("~/.claude-work/", HOME)).toBe("/Users/me/.claude-work");
    expect(configFolder("/Users/me/.claude", HOME)).toBeNull();
    expect(configFolder("~/.claude/", HOME)).toBeNull();
    expect(configFolder("relative/dir", HOME)).toBeNull();
    expect(configFolder("", HOME)).toBeNull();
    expect(configFolder(null, HOME)).toBeNull();
  });

  test("is read from the environment as macOS's ps prints it, a value with spaces kept up to the next variable", () => {
    const ps = "claude --resume abc-1 --model opus TERM=xterm CLAUDE_CONFIG_DIR=/Users/me/Claude Work HOME=/Users/me\n";
    expect(configInEnv(ps)).toBe("/Users/me/Claude Work");
    expect(configInEnv("claude TERM=xterm CLAUDE_CONFIG_DIR=/Users/me/.claude-work\n")).toBe("/Users/me/.claude-work");
    expect(configInEnv("claude TERM=xterm HOME=/Users/me\n")).toBeNull();
  });

  test("is read from Linux's environ, one variable per NUL", () => {
    expect(configInEnv("TERM=xterm\0CLAUDE_CONFIG_DIR=/home/me/.claude-work\0HOME=/home/me\0")).toBe("/home/me/.claude-work");
    expect(configInEnv("TERM=xterm\0HOME=/home/me\0")).toBeNull();
  });

  test("is read from a terminal's argv, as env's argument or in a shell's command", () => {
    expect(configInArgv(["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "env", "CLAUDE_CONFIG_DIR=/Users/me/Claude Work", "claude"])).toBe("/Users/me/Claude Work");
    expect(configInArgv(["sh", "-c", "CLAUDE_CONFIG_DIR='/Users/me/Claude Work' claude --model opus"])).toBe("/Users/me/Claude Work");
    expect(configInArgv(["sh", "-c", "cd /w && CLAUDE_CONFIG_DIR=~/.claude-work claude"])).toBe("~/.claude-work");
    expect(configInArgv(["claude", "--model", "opus"])).toBeNull();
    expect(configInArgv(null)).toBeNull();
  });

  test("the environment wins when it was read; the argv counts only when it couldn't be", () => {
    const argv = ["env", "CLAUDE_CONFIG_DIR=/Users/me/.claude-work", "claude"];
    expect(claudeConfig({ env: "claude PATH=/usr/bin HOME=/Users/me", argv, home: HOME })).toBeNull();
    expect(claudeConfig({ env: "PATH=/usr/bin\0HOME=/Users/me\0", argv, home: HOME })).toBeNull();
    expect(claudeConfig({ env: null, argv, home: HOME })).toBe("/Users/me/.claude-work");
    expect(claudeConfig({ env: "claude PATH=/usr/bin CLAUDE_CONFIG_DIR=/Users/me/.claude", argv, home: HOME })).toBeNull();
  });

  test("a ps that shows the command without its environment counts as not read", () => {
    const argv = ["env", "CLAUDE_CONFIG_DIR=/Users/me/.claude-work", "claude"];
    expect(claudeConfig({ env: "claude --model opus\n", argv, home: HOME })).toBe("/Users/me/.claude-work");
  });

  test("reads Linux's environ first, else asks ps, and with neither goes by the argv", async () => {
    const asked: string[][] = [];
    const io = (proc: string | null, ps: { code: number; stdout: string } | Error) => ({
      read: async (path: string) => {
        asked.push(["read", path]);
        if (proc === null) throw new Error("no such file");
        return proc;
      },
      exec: async (command: string, args: string[]) => {
        asked.push([command, ...args]);
        if (ps instanceof Error) throw ps;
        return { ...ps, stderr: "" };
      },
    });
    expect(await findConfig(io("PATH=/usr/bin\0CLAUDE_CONFIG_DIR=/home/me/.cw\0", { code: 0, stdout: "" }), 42, [], "/home/me")).toBe("/home/me/.cw");
    expect(asked).toEqual([["read", "/proc/42/environ"]]);
    asked.length = 0;
    expect(await findConfig(io(null, { code: 0, stdout: "claude PATH=/usr/bin CLAUDE_CONFIG_DIR=/Users/me/.cw TERM=x" }), 42, [], HOME)).toBe("/Users/me/.cw");
    expect(asked).toEqual([
      ["read", "/proc/42/environ"],
      ["ps", "-E", "-ww", "-o", "command=", "-p", "42"],
    ]);
    const argv = ["env", "CLAUDE_CONFIG_DIR=/Users/me/.cw", "claude"];
    expect(await findConfig(io(null, { code: 1, stdout: "" }), 42, argv, HOME)).toBe("/Users/me/.cw");
    expect(await findConfig(io(null, new Error("no ps")), 42, argv, HOME)).toBe("/Users/me/.cw");
    asked.length = 0;
    expect(await findConfig(io(null, { code: 0, stdout: "" }), undefined, argv, HOME)).toBe("/Users/me/.cw");
    expect(asked).toEqual([]);
  });

  test("a Claude started from Herdr carries it through env only when it isn't the default", () => {
    expect(withConfig(["claude", "--resume", "abc-1"], "/Users/me/Claude Work")).toEqual(["env", "CLAUDE_CONFIG_DIR=/Users/me/Claude Work", "claude", "--resume", "abc-1"]);
    expect(withConfig(["claude"], null)).toEqual(["claude"]);
  });
});

describe("shells", () => {
  test("knows login shells by name or path", () => {
    expect(isShell("/bin/zsh")).toBe(true);
    expect(isShell("-zsh")).toBe(true);
    expect(isShell("fish")).toBe(true);
    expect(isShell("claude")).toBe(false);
    expect(isShell("vim")).toBe(false);
  });
});

describe("the command", () => {
  test("quotes only what needs it", () => {
    expect(quote("/w/app")).toBe("/w/app");
    expect(quote("/w/My App/ação")).toBe("'/w/My App/ação'");
    expect(quote("/w/it's")).toBeNull();
    expect(quote("/w/a\\b")).toBeNull();
    expect(quote("/w/a\nb")).toBeNull();
  });

  test("goes to the folder and resumes with the kept options", () => {
    expect(resumeCommand({ session: SESSION_ID, args: ["--dangerously-skip-permissions"], cwd: "/w/My App" })).toBe("cd '/w/My App' && claude --resume 152ba1e2-45b7-4fc9-83c9-33b8dfdadf6e --dangerously-skip-permissions");
  });

  test("refuses a folder it can't type", () => {
    expect(resumeCommand({ session: SESSION_ID, args: ["--dangerously-skip-permissions"], cwd: "/w/it's" })).toBeNull();
    expect(resumeCommand({ session: SESSION_ID, args: [], cwd: "/w/app", config: "/Users/me/it's" })).toBeNull();
  });

  test("sets the config folder for that command only, when the Claude had its own", () => {
    expect(resumeCommand({ session: SESSION_ID, args: ["--model", "opus"], cwd: "/w/app", config: "/Users/me/Claude Work" })).toBe(
      `cd /w/app && CLAUDE_CONFIG_DIR='/Users/me/Claude Work' claude --resume ${SESSION_ID} --model opus`,
    );
    expect(resumeCommand({ session: SESSION_ID, args: [], cwd: "/w/app", config: null })).toBe(`cd /w/app && claude --resume ${SESSION_ID}`);
  });
});

describe("the layout tree", () => {
  const withSidebar = (px?: number) => ({ id: "root", children: [{ id: "views", children: [{ id: "sidebar", size: px == null ? undefined : { px } }] }] });

  test("findNode reaches a node at any depth, and gives null for one the tree doesn't have", () => {
    expect(findNode(withSidebar(268), "sidebar")).toEqual({ id: "sidebar", size: { px: 268 } });
    expect(findNode(withSidebar(268), "missing")).toBeNull();
    expect(findNode(null, "sidebar")).toBeNull();
  });

  test("the sidebar is folded under 160 px, and open without a width", () => {
    expect(sidebarPx(withSidebar(44))).toBe(44);
    expect(isNarrow(withSidebar(44))).toBe(true);
    expect(isNarrow(withSidebar(159))).toBe(true);
    expect(isNarrow(withSidebar(160))).toBe(false);
    expect(isNarrow(withSidebar())).toBe(false);
    expect(isNarrow({ id: "root" })).toBe(false);
  });
});

describe("paths", () => {
  test("a path's name and folder, with or without a trailing slash", () => {
    expect(nameOf("/w/app/NOTES.md")).toBe("NOTES.md");
    expect(nameOf("/w/app/")).toBe("app");
    expect(folderOf("/w/app/NOTES.md")).toBe("/w/app");
    expect(folderOf("/NOTES.md")).toBe("/");
    expect(folderOf("a/b.ts")).toBe("a");
    expect(folderOf("b.ts")).toBe("");
  });

  test("an absolute path loses its . and .. parts and doubled slashes, and a relative one stays as it is", () => {
    expect(normalPath("/w/app/./notes.md")).toBe("/w/app/notes.md");
    expect(normalPath("/w/app/docs/../notes.md")).toBe("/w/app/notes.md");
    expect(normalPath("/w//app/")).toBe("/w/app");
    expect(normalPath("docs/./a.md")).toBe("docs/./a.md");
  });

  test("a folder under home starts with ~", () => {
    expect(shortFolder("/Users/me/work/app", "/Users/me")).toBe("~/work/app");
    expect(shortFolder("/Users/me", "/Users/me")).toBe("~");
    expect(shortFolder("/Users/meg/app", "/Users/me")).toBe("/Users/meg/app");
  });

  test("~ and ~/ expand to the home folder, and nothing else does", () => {
    expect(expandHome("~", "/Users/me")).toBe("/Users/me");
    expect(expandHome("~/work/app", "/Users/me/")).toBe("/Users/me/work/app");
    expect(expandHome("~me/app", "/Users/me")).toBe("~me/app");
    expect(expandHome("/srv/~/x", "/Users/me")).toBe("/srv/~/x");
  });

  test("a Windows path has a drive or a share, with either slash", () => {
    for (const path of ["C:\\w", "c:/w", "C:\\", "\\\\srv\\share", "\\\\srv\\share\\w", "//srv/share/w"]) expect(isWinPath(path)).toBe(true);
    for (const path of ["/w/app", "C:", "a/b", "a:b", "~\\w", "", null]) expect(isWinPath(path)).toBe(false);
  });

  test("a Windows path's name and folder stop at its drive or share", () => {
    expect([nameOf("C:\\w\\a.md"), nameOf("C:/w/app/"), nameOf("C:\\"), nameOf("\\\\srv\\share\\w")]).toEqual(["a.md", "app", "C:\\", "w"]);
    expect([folderOf("C:\\w\\a.md"), folderOf("C:/w"), folderOf("C:\\"), folderOf("C:\\w/a.md")]).toEqual(["C:\\w", "C:/", "C:\\", "C:\\w"]);
    expect([folderOf("\\\\srv\\share\\w"), folderOf("\\\\srv\\share")]).toEqual(["\\\\srv\\share\\", "\\\\srv\\share\\"]);
    expect([nativePath("C:/w/a.md"), nativePath("/w/a.md")]).toEqual(["C:\\w\\a.md", "/w/a.md"]);
  });

  test("a backslash in a name elsewhere is part of the name", () => {
    expect(nameOf("/w/a\\b.md")).toBe("a\\b.md");
    expect(folderOf("/w/a\\b.md")).toBe("/w");
    expect(expandHome("~\\x", "/Users/me")).toBe("~\\x");
  });

  test("~ stands for a Windows home too", () => {
    expect(shortFolder("C:\\Users\\me\\w", "C:\\Users\\me")).toBe("~\\w");
    expect(shortFolder("C:\\Users\\meg", "C:\\Users\\me")).toBe("C:\\Users\\meg");
    expect(expandHome("~/w/app", "C:\\Users\\me")).toBe("C:\\Users\\me\\w\\app");
    expect(expandHome("~\\w", "C:\\Users\\me")).toBe("C:\\Users\\me\\w");
  });

  test("Markdown files end in .md, .markdown or .mdx, in any case", () => {
    for (const name of ["a.md", "b.MARKDOWN", "c.mdx"]) expect(MARKDOWN_FILE.test(name)).toBe(true);
    for (const name of ["a.mdown", "b.md.txt", "md"]) expect(MARKDOWN_FILE.test(name)).toBe(false);
  });
});

describe("when each agent's state began", () => {
  const agent = (address: string, status: string) => ({ address, status });

  test("a change of state is stamped, and done turning idle is not a change", () => {
    const first = track({}, [agent("a", "working")], 100);
    expect(first).toEqual({ changed: { a: { s: "working", at: 100 } }, dirty: true });
    const done = track(first.changed, [agent("a", "done")], 200);
    expect(done.changed.a).toEqual({ s: "idle", at: 200 });
    const looked = track(done.changed, [agent("a", "idle")], 300);
    expect(looked.dirty).toBe(false);
    expect(looked.changed).toBe(done.changed);
  });

  test("a gone agent's stamp is forgotten after 30 days, and kept before", () => {
    const day = 86_400_000;
    const stamps = { old: { s: "idle", at: 0 }, recent: { s: "idle", at: 20 * day } };
    const next = track(stamps, [agent("new", "working")], 31 * day);
    expect(Object.keys(next.changed).sort()).toEqual(["new", "recent"]);
  });

  test("a broken store starts empty", () => {
    expect(readChanged("not json")).toEqual({});
    expect(readChanged("[1]")).toEqual({});
    expect(readChanged(null)).toEqual({});
    expect(readChanged('{"a":{"s":"idle","at":1}}')).toEqual({ a: { s: "idle", at: 1 } });
  });
});

describe("time", () => {
  test("a short time reads as now, minutes, hours or days", () => {
    expect(shortAgo(1_000, 1_000 + 30_000)).toBe("now");
    expect(shortAgo(0, 2 * 60_000)).toBe("2m");
    expect(shortAgo(0, 6 * 3_600_000)).toBe("6h");
    expect(shortAgo(0, 30 * 3_600_000)).toBe("1d");
    expect(shortAgo(5_000, 0)).toBe("now");
  });

  test("a long one says ago, and nothing for no time", () => {
    expect(longAgo(1_000, 1_000 + 30_000)).toBe("just now");
    expect(longAgo(0, 5)).toBe("");
    expect(longAgo(1, 1 + 3 * 3_600_000)).toBe("3h ago");
    expect(longAgo(1, 1 + 50 * 3_600_000)).toBe("2d ago");
  });
});

describe("urgency", () => {
  test("follows Herdr's order: blocked, done, working, idle", () => {
    expect(mostUrgent(["idle", "working", "blocked", "done"])).toBe("blocked");
    expect(mostUrgent(["idle", "working", "done"])).toBe("done");
    expect(RANK).toEqual({ blocked: 4, done: 3, working: 2, idle: 1 });
  });

  test("no known status gives null", () => {
    expect(mostUrgent([])).toBeNull();
    expect(mostUrgent([null, "error"])).toBeNull();
  });
});

describe("the stamps in storage", () => {
  test("are saved and loaded under changed, and a broken store gives none", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    saveChanged({ a: { s: "idle", at: 1 } }, storage);
    expect(store.get("changed")).toBe('{"a":{"s":"idle","at":1}}');
    expect(loadChanged(storage)).toEqual({ a: { s: "idle", at: 1 } });
    const broken = { getItem() { throw new Error("no storage"); }, setItem() { throw new Error("no storage"); } };
    expect(loadChanged(broken)).toEqual({});
    expect(() => saveChanged({}, broken)).not.toThrow();
  });
});

describe("machines", () => {
  const ls = (machines: unknown[]) => ({ code: 0, stdout: JSON.stringify({ machines }), stderr: "" });

  test("reads hc machine ls, leaving out the short-lived ones, and nothing when it fails", () => {
    expect(parseMachines(ls([{ name: "vps" }, { name: "box", temporary: true }]))).toEqual([{ name: "vps" }]);
    expect(parseMachines({ code: 1, stdout: "", stderr: "down" })).toBeNull();
    expect(parseMachines({ code: 0, stdout: "not json", stderr: "" })).toBeNull();
  });

  test("tells a login, a rebuilt machine and agents that stop on disconnect", () => {
    expect(loginCommand({ name: "vps", state: "needs_login" })).toBe("hc machine login vps");
    expect(loginCommand({ name: "vps", state: "connected" })).toBeNull();
    expect(isRebuilt({ state: "unreachable", why: 'a different core answers there ("x")' })).toBe(true);
    expect(isRebuilt({ state: "unreachable", why: "timed out" })).toBe(false);
    expect(stopsOnLogout({ keeps_running_after_logout: false })).toBe(true);
    expect(stopsOnLogout({})).toBe(false);
  });

  test("Connect forgets the machine and adds it again the way it was added", () => {
    expect(connectSteps({ name: "vps", target: "me@vps" })).toEqual([
      ["machine", "rm", "vps", "--json"],
      ["machine", "add", "me@vps", "--name", "vps", "--json"],
    ]);
    expect(connectSteps({ name: "box", target: "jump", via: true, session: "s1" })[1]).toEqual(["machine", "add", "--via", "jump", "--name", "box", "--session", "s1", "--json"]);
  });

  test("groups spaces under this computer, then each other machine by name", () => {
    const spaces = [{ id: "a", machine: null }, { id: "b", machine: "vps" }, { id: "c", machine: "box" }];
    const groups = machineGroups(spaces, [{ name: "vps", state: "connected" }, { name: "zed", state: "needs_login" }], [{ name: null, layout: "ready" }, { name: "box", layout: "loading" }]);
    expect(groups?.map((group: { name: string | null }) => group.name)).toEqual([null, "box", "vps", "zed"]);
    expect(groups?.[0]?.spaces.map((space: { id: string }) => space.id)).toEqual(["a"]);
    expect(groups?.[1]?.note).toEqual({ text: "loading…", tone: "unknown" });
    expect(groups?.[3]?.note).toEqual({ text: "needs login", tone: "blocked" });
    expect(groups?.[2]?.ready).toBe(true);
  });

  test("with no other machine there are no groups", () => {
    expect(machineGroups([{ id: "a", machine: null }], [], [{ name: null, layout: "ready" }])).toBeNull();
  });
});

describe("ageOf", () => {
  test("is Herdr's own time for the agent's state, and the list's stamp when Herdr has none", () => {
    const changed = { a: { s: "working", at: 500 } };
    expect(ageOf({ address: "a", since: 900 }, changed)).toBe(900);
    expect(ageOf({ address: "a", since: null }, changed)).toBe(500);
    expect(ageOf({ address: "b", since: null }, changed)).toBe(0);
  });
});

describe("ink", () => {
  const dark = { background: "#101010", foreground: "#FFFFFF", muted: "#A0A0A0", dim: "#505050", hover: "#282828", accent: "#FFC799" };
  const light = { background: "#F6F6F6", foreground: "#1A1A1A", muted: "#555555", dim: "#888888", hover: "#E0E0E0", accent: "#C45500" };

  test("tells a light color from a dark one by which text reads better on it", () => {
    expect(isLight("#EFF1F5")).toBe(true);
    expect(isLight("#FFC799")).toBe(true);
    expect(isLight("#1E2030")).toBe(false);
    expect(isLight("#000000")).toBe(false);
  });

  test("mixes two colors by a weight", () => {
    expect(mixColor("#000000", "#FFFFFF", 0)).toBe("#000000");
    expect(mixColor("#000000", "#FFFFFF", 1)).toBe("#ffffff");
    expect(mixColor("#102030", "#305070", 0.5)).toBe("#203850");
  });

  test("on a program's dark color, text is the theme's light ink, and the rest mixes toward it", () => {
    const t = inkOn("#1E2030", dark);
    expect(t.foreground).toBe("#FFFFFF");
    expect(t.muted).toBe(mixColor("#1E2030", "#FFFFFF", 0.8));
    expect(t.dim).toBe(mixColor("#1E2030", "#FFFFFF", 0.6));
    expect(t.hover).toBe(mixColor("#1E2030", "#FFFFFF", 0.12));
    expect(t.accent).toBe("#FFC799");
  });

  test("on a light color, text is the theme's dark ink, in a dark theme and a light one", () => {
    expect(inkOn("#EFF1F5", dark).foreground).toBe("#101010");
    expect(inkOn("#EFF1F5", light).foreground).toBe("#1A1A1A");
    expect(inkOn("#1E2030", light).foreground).toBe("#F6F6F6");
  });

  test("without a program color the theme stays as it is", () => {
    expect(inkOn(null, dark)).toBe(dark);
  });
});
