import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { failingMark, failuresToTell, HOT_MS, LONG_RUN_MS, nextWait, noticeOf, parseRemote, queryOf, readAnswer, stateOf, summarize, targetsOf, WAIT } from "../lib/checks.js";
import { placeKey } from "../lib/find-files.js";
import { parseCheckouts, pushesOf, READ_CHECKOUTS } from "../mods/checks/git.js";
import { askGithub } from "../mods/checks/github.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const run = (name: string, conclusion: string | null, more: Record<string, any> = {}) => ({
  __typename: "CheckRun",
  name,
  status: conclusion ? "COMPLETED" : "IN_PROGRESS",
  conclusion,
  detailsUrl: `https://github.com/me/app/actions/runs/1/job/${more.job ?? 7}`,
  startedAt: more.at ?? "2026-12-28T10:00:00Z",
  checkSuite: { workflowRun: { event: more.event ?? "push", workflow: { name: more.workflow ?? "CI" } } },
});
const status = (context: string, state: string, at = "2026-12-28T10:00:00Z") => ({ __typename: "StatusContext", context, state, targetUrl: "https://deploys.example/1", createdAt: at });
const rollup = (nodes: any[], state = "FAILURE", totalCount = nodes.length) => ({ state, contexts: { totalCount, nodes } });
const pull = (number: number, head: string, nodes: any[] = [], sha = "s1") => ({ number, url: `https://github.com/me/app/pull/${number}`, headRefOid: sha, headRepository: { nameWithOwner: head }, commits: { nodes: [{ commit: { statusCheckRollup: nodes.length ? rollup(nodes) : null } }] } });
const checkout = (root: string, branch: string | null, more = {}) => ({ on: null, root, repo: { owner: "me", name: "app" }, branch, pushed: null, ...more }) as any;

describe("which repository", () => {
  test("every way of writing a GitHub remote gives the owner and the name", () => {
    for (const url of ["git@github.com:me/app.git", "https://github.com/me/app", "https://token@github.com/me/app.git", "ssh://git@github.com/me/app.git", "ssh://git@ssh.github.com:443/me/app.git", "git@github.com-work:me/app.git", "https://github.com/me/app/\n"]) expect(parseRemote(url)).toEqual({ owner: "me", name: "app" });
    expect(parseRemote("git@github.com:me/a.b.git")).toEqual({ owner: "me", name: "a.b" });
  });

  test("another host is none", () => {
    for (const url of ["git@gitlab.com:me/app.git", "https://notgithub.com/me/app", "https://github.com.evil.dev/me/app", "/srv/app.git", "", null]) expect(parseRemote(url)).toBeNull();
  });
});

describe("which pull request", () => {
  const targets = targetsOf([checkout("/w/a", "feat/x"), checkout("/w/b", "feat/x"), checkout("/w/c", null)]);

  test("a branch open in two places is asked for once, quoted, and a detached one never", () => {
    expect(targets).toEqual([{ owner: "me", name: "app", branch: "feat/x" }]);
    expect(queryOf([{ owner: "me", name: "app", branch: 'a"b' }])).toContain('headRefName:"a\\"b"');
  });

  test("a stranger's branch of the same name is passed over", () => {
    const data = { rateLimit: { remaining: 4000 }, r0: { nameWithOwner: "Me/App", parent: null, pullRequests: { nodes: [pull(9, "stranger/app"), pull(12, "me/app", [run("test", "FAILURE")])] } } };
    const answer = readAnswer(JSON.stringify({ data }), targets) as any;
    expect(answer.remaining).toBe(4000);
    const state = stateOf([checkout("/w/a", "feat/x"), checkout("/w/b", "feat/x"), checkout("/w/d", "other")], answer.pulls) as any;
    expect(Object.keys(state)).toEqual([placeKey(null, "/w/a"), placeKey(null, "/w/b")]);
    expect(state[placeKey(null, "/w/a")]).toMatchObject({ number: 12, repo: "Me/App", sha: "s1", state: "failing", branch: "feat/x" });
  });

  test("only a stranger's gives nothing; a fork's is found in its parent", () => {
    const only = { r0: { nameWithOwner: "me/app", parent: null, pullRequests: { nodes: [pull(9, "stranger/app")] } } };
    expect((readAnswer(JSON.stringify({ data: only }), targets) as any).pulls.size).toBe(0);
    const forked = { r0: { nameWithOwner: "me/app", pullRequests: { nodes: [] }, parent: { nameWithOwner: "org/app", pullRequests: { nodes: [pull(3, "other/app"), pull(4, "me/app")] } } } };
    expect([...(readAnswer(JSON.stringify({ data: forked }), targets) as any).pulls.values()][0]).toMatchObject({ number: 4, repo: "org/app", state: "none" });
  });

  test("one repository gone leaves the others, and no data is no answer", () => {
    const two = targetsOf([checkout("/a", "x"), checkout("/b", "y")]);
    const data = { r0: null, r1: { nameWithOwner: "me/app", parent: null, pullRequests: { nodes: [pull(5, "me/app")] } } };
    expect((readAnswer(JSON.stringify({ data, errors: [{ type: "NOT_FOUND" }] }), two) as any).pulls.size).toBe(1);
    expect(readAnswer("gh: offline", two)).toBeNull();
  });
});

describe("what the checks say", () => {
  test("failed, running and passed", () => {
    expect(summarize(rollup([run("test", "FAILURE", { job: 42 }), run("lint", null), run("build", "SUCCESS")]))).toEqual({ state: "failing", total: 3, running: 1, failed: [{ name: "test", url: "https://github.com/me/app/actions/runs/1/job/42", job: "42" }] });
    expect(summarize(rollup([run("lint", null), run("build", "SUCCESS")], "PENDING"))).toMatchObject({ state: "running", running: 1 });
    expect(summarize(rollup([run("a", "SUCCESS"), run("b", "SKIPPED"), run("c", "NEUTRAL")], "SUCCESS")).state).toBe("passed");
    for (const conclusion of ["TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]) expect(summarize(rollup([run("a", conclusion)])).state).toBe("failing");
  });

  test("cancelled runs aren't a failure, though GitHub's own total says so", () => {
    expect(summarize(rollup([run("test", "CANCELLED"), run("lint", "SUCCESS")])).state).toBe("passed");
    expect(summarize(rollup([run("test", "CANCELLED")])).state).toBe("cancelled");
  });

  test("a check run again counts once, by its latest, apart from the same name on another event", () => {
    const again = [run("test", "SUCCESS", { at: "2026-12-28T11:00:00Z" }), run("test", "FAILURE")];
    expect(summarize(rollup(again))).toMatchObject({ state: "passed", total: 1 });
    expect(summarize(rollup([...again, run("test", "FAILURE", { event: "pull_request" })]))).toMatchObject({ state: "failing", total: 2 });
  });

  test("another service's check has a link and no job", () => {
    expect(summarize(rollup([status("deploy", "FAILURE"), status("review", "PENDING")]))).toEqual({ state: "failing", total: 2, running: 1, failed: [{ name: "deploy", url: "https://deploys.example/1", job: null }] });
  });

  test("no checks is not passed, and a failure past the first hundred still shows", () => {
    expect(summarize(null).state).toBe("none");
    expect(summarize(rollup([run("a", "SUCCESS")], "FAILURE", 140))).toMatchObject({ state: "failing", failed: [{ name: "One of the other checks" }] });
  });
});

describe("when to tell", () => {
  const at = checkout("/w/a", "feat/x");
  const failing = (more = {}) => ({ [placeKey(null, "/w/a")]: { repo: "me/app", number: 12, sha: "s1", state: "failing", running: 0, failed: [{ name: "test" }], branch: "feat/x", ...more } });
  const ask = (state: any, more = {}) => failuresToTell({ checkouts: [at], state, told: {}, since: {}, now: 0, ...more }) as any;

  test("once per commit, also after a restart, and again for the next commit", () => {
    const first = ask(failing());
    expect(first.news).toHaveLength(1);
    expect(ask(failing(), { told: JSON.parse(JSON.stringify(first.told)) }).news).toHaveLength(0);
    expect(ask(failing({ sha: "s2" }), { told: first.told }).news).toHaveLength(1);
    expect(ask(failing({ state: "passed" })).news).toHaveLength(0);
  });

  test("it waits for the checks still running, for five minutes at most", () => {
    const first = ask(failing({ running: 2 }), { now: 1000 });
    expect(first.news).toHaveLength(0);
    const later = ask(failing({ running: 1 }), { since: first.since, now: LONG_RUN_MS });
    expect(later.news).toHaveLength(0);
    expect(ask(failing({ running: 1 }), { since: later.since, now: 1000 + LONG_RUN_MS }).news).toHaveLength(1);
    expect(ask(failing(), { since: later.since, now: 2000 }).news).toHaveLength(1);
  });

  test("one toast for two checkouts of a branch, none where another mod follows it", () => {
    const two = { ...failing(), [placeKey(null, "/w/b")]: failing()[placeKey(null, "/w/a")] };
    expect(ask(two, { checkouts: [at, checkout("/w/b", "feat/x")] }).news).toHaveLength(1);
    const quiet = ask(failing(), { followed: { "/w/a": { text: "PR" } } });
    expect(quiet.news).toHaveLength(0);
    expect(quiet.told).toEqual({ "me/app#12": "s1" });
  });

  test("the notice names three checks and counts the rest", () => {
    const state: any = failing({ failed: ["a", "b", "c", "d", "e"].map((name) => ({ name })) });
    expect(noticeOf({ checkout: at, pull: state[placeKey(null, "/w/a")] })).toEqual({ title: "Checks failed on feat/x", body: "a, b, c and 2 more · app #12" });
  });

  test("the waits: running, just pushed, idle, and low on points", () => {
    const wait = (state: any, more = {}) => nextWait({ state, remaining: 4000, pushedAt: -Infinity, now: 0, ...more });
    expect(wait({ a: { running: 1 } })).toBe(WAIT.running);
    expect(wait({}, { pushedAt: 0, now: HOT_MS - 1 })).toBe(WAIT.running);
    expect(wait({ a: { problem: "signin" } }, { pushedAt: 0, now: HOT_MS })).toBe(WAIT.idle);
    expect(wait({ a: { running: 1 } }, { remaining: 499 })).toBe(WAIT.low);
  });

  test("only a failing pull request marks its worktree", () => {
    expect(failingMark({ state: "failing", failed: [{ name: "test" }, { name: "lint" }] })).toEqual({ label: "failing", tone: "blocked", tooltip: "Checks failed: test, lint" });
    expect(failingMark({ state: "running", failed: [] })).toBeNull();
    expect(failingMark({ problem: "signin" })).toBeNull();
    expect(failingMark(undefined)).toBeNull();
  });
});

test("the checkouts are read from real repositories, and a push changes what was read", () => {
  const dir = realpathSync(tempDir());
  const app = join(dir, "my app");
  mkdirSync(join(app, "src"), { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: app, encoding: "utf8" });
  git("init", "-q", "-b", "feat/x");
  git("commit", "-q", "--allow-empty", "-m", "one");
  git("remote", "add", "origin", "git@github.com:me/app.git");
  const read = () => parseCheckouts(execFileSync("sh", ["-c", READ_CHECKOUTS, "sh", app, join(app, "src"), join(dir, "gone")], { encoding: "utf8" }));
  const before = read();
  expect(before).toEqual([{ on: null, root: app, repo: { owner: "me", name: "app" }, branch: "feat/x", pushed: null }]);
  git("update-ref", "refs/remotes/origin/feat/x", "HEAD");
  expect(pushesOf(read())).not.toBe(pushesOf(before));
  git("checkout", "-q", "--detach");
  expect(read()[0]?.branch).toBeNull();
});

describe("asking GitHub", () => {
  const targets = [{ owner: "me", name: "app", branch: "x" }];

  test("gh is looked for outside PATH, and its absence is a problem of its own", async () => {
    const tried: string[] = [];
    const exec = async (command: string) => {
      tried.push(command);
      if (command === "gh") throw new Error("not found");
      return { code: 0, stdout: '{"data":{"r0":null}}', stderr: "" };
    };
    expect(await askGithub(exec, targets)).toMatchObject({ remaining: null });
    expect(tried).toEqual(["gh", "/opt/homebrew/bin/gh"]);
    expect(await askGithub(async () => { throw new Error("not found"); }, targets)).toEqual({ problem: "missing" });
  });

  test("signed out is told apart from no network", async () => {
    const fail = (code: number, stderr: string) => async () => ({ code, stdout: "", stderr });
    expect(await askGithub(fail(4, "To get started with GitHub CLI, please run:  gh auth login"), targets)).toEqual({ problem: "signin" });
    expect(await askGithub(fail(1, "error connecting to api.github.com"), targets)).toBeNull();
  });
});
