import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { keepAnswers, longLeft, nextAsk, placeOf, popupSize, programsOf, railTip, readAnswer, rowTip, shortLeft, toneOf, toTell, worstTone } from "../lib/usage.js";
import { askProgram, SCRIPTS } from "../mods/usage/ask.js";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const NOW = Date.UTC(2026, 11, 28, 4);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FRIDAY = Date.UTC(2027, 0, 1, 14);

const claudeSays = (response: unknown) => ({ code: 0, stdout: `${JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: "nuoh", response } })}\n`, stderr: "" });
const weekly = (percent: number, over: Record<string, unknown> = {}) => ({ kind: "weekly_all", group: "weekly", percent, resets_at: "2027-01-01T14:00:00+00:00", scope: null, ...over });
const fable = weekly(0, { kind: "weekly_scoped", scope: { model: { display_name: "Fable" } }, scope_key: "fable" });
const claude = (limits: unknown[], over: Record<string, unknown> = {}) => claudeSays({ subscription_type: "max", rate_limits_available: true, rate_limits: { five_hour: null, seven_day: { utilization: 8, resets_at: "2027-01-01T14:00:00+00:00" }, limits, ...over } });
const codexSays = (message: unknown) => ({ code: 0, stdout: `${JSON.stringify({ id: 2, ...(message as object) })}\n`, stderr: "" });
const codexRates = { limitId: "codex", limitName: null, primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: (NOW + 2 * HOUR) / 1000 }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: (NOW + 3 * DAY) / 1000 }, planType: "plus" };
const state = (limits: unknown[], readAt = NOW) => keepAnswers({}, { claude: readAnswer("claude", claude(limits)) }, readAt);

describe("Claude's answer", () => {
  test("gives its plan and each limit, the general week and a model's", () => {
    expect(readAnswer("claude", claude([weekly(8), fable]))).toEqual({
      state: "ok",
      plan: "max",
      limits: [
        { id: "weekly_all", hours: 168, name: null, scope: null, percent: 8, resetsAt: FRIDAY },
        { id: "weekly_scoped:fable", hours: 168, name: null, scope: "Fable", percent: 0, resetsAt: FRIDAY },
      ],
    });
  });

  test("the 5-hour limit comes first when there is one, from the list or beside it", () => {
    const five = { utilization: 31, resets_at: "2026-12-28T06:00:00Z" };
    const beside = readAnswer("claude", claude([weekly(8)], { five_hour: five }));
    expect(beside.limits.map((one: { hours: number; percent: number }) => [one.hours, one.percent])).toEqual([[5, 31], [168, 8]]);
    const listed = readAnswer("claude", claude([weekly(8), { kind: "session", group: "session", percent: 31, resets_at: five.resets_at }], { five_hour: five }));
    expect(listed.limits.map((one: { hours: number }) => one.hours)).toEqual([5, 168]);
  });

  test("reads the precise percent, which Claude rounds up in the other, so it matches its status line", () => {
    expect(readAnswer("claude", claude([weekly(8, { percent_precise: 7.3 })])).limits[0].percent).toBe(7);
    expect(readAnswer("claude", claude([], { seven_day: { utilization: 8, utilization_precise: 7.3, resets_at: null } })).limits[0].percent).toBe(7);
  });

  test("without the list, the week still comes", () => {
    expect(readAnswer("claude", claude(null as never)).limits).toHaveLength(1);
  });

  test("a limit of an unknown kind keeps its own words", () => {
    const answer = readAnswer("claude", claude([{ kind: "team_pool", group: "other", percent: 50, resets_at: null }, weekly(8)]));
    const [program] = programsOf(keepAnswers({}, { claude: answer }, NOW), NOW);
    expect(program.limits.map((one: { label: string; renews: string | null }) => [one.label, one.renews])).toEqual([["Week", "renews in 4d 10h"], ["team pool", null]]);
  });

  test("signed out, on an API key or not installed, it has no row", () => {
    expect(readAnswer("claude", claudeSays({ subscription_type: null, rate_limits_available: false, rate_limits: null }))).toEqual({ state: "none" });
    expect(readAnswer("claude", { code: 127, stdout: "", stderr: "" })).toEqual({ state: "none" });
  });

  test("says why it couldn't be read", () => {
    const problem = (result: unknown) => readAnswer("claude", result as never).problem;
    expect(problem(null)).toBe("Claude didn't answer");
    expect(problem({ code: 1, stdout: "" })).toBe("Claude didn't answer");
    expect(problem({ code: 0, stdout: "oops" })).toBe("Claude's answer wasn't understood");
    expect(problem({ code: 0, stdout: '{"response":{"subtype":"error","error":"Unknown\\n request"}}' })).toBe("Claude said: Unknown request");
    expect(problem(claudeSays({ rate_limits_available: true, rate_limits: null }))).toBe("Claude couldn't read its limits");
  });
});

describe("Codex's answer", () => {
  test("gives both periods, and another limit under its own name, without the account", () => {
    const answer = readAnswer("codex", codexSays({ result: { accountId: "secret", rateLimits: codexRates, rateLimitsByLimitId: { codex: codexRates, extra: { ...codexRates, limitId: "extra", limitName: "Spark", secondary: null } } } }));
    expect(answer.plan).toBe("plus");
    expect(answer.limits.map((one: { id: string; hours: number; percent: number; resetsAt: number }) => [one.id, one.hours, one.percent, one.resetsAt])).toEqual([
      ["primary", 5, 12, NOW + 2 * HOUR],
      ["secondary", 168, 40, NOW + 3 * DAY],
      ["Spark:primary", 5, 12, NOW + 2 * HOUR],
    ]);
    expect(JSON.stringify(answer)).not.toContain("secret");
  });

  test("signed out it has no row, and another error is said", () => {
    expect(readAnswer("codex", codexSays({ error: { code: -32600, message: "codex account authentication required to read rate limits" } }))).toEqual({ state: "none" });
    expect(readAnswer("codex", codexSays({ error: { message: "failed to fetch" } })).problem).toBe("Codex said: failed to fetch");
    expect(readAnswer("codex", codexSays({ result: {} })).problem).toBe("Codex's answer wasn't understood");
  });
});

describe("what is kept", () => {
  test("a failed reading keeps the last one with its reason, and a signed out program goes", () => {
    const first = state([weekly(8)]);
    const second = keepAnswers(first, { claude: { state: "failed", problem: "Claude didn't answer" } }, NOW + 60_000);
    expect(second.claude).toMatchObject({ readAt: NOW, problem: "Claude didn't answer", limits: [{ percent: 8 }] });
    expect(keepAnswers(second, { claude: { state: "none" } }, NOW)).toEqual({});
    expect(keepAnswers({ ...first, reading: true }, { claude: { state: "none" } }, NOW)).toEqual({});
  });

  test("the next reading is in 5 minutes, or right after a renewal, never at once", () => {
    const at = (left: number) => ({ codex: { limits: [{ percent: 1, resetsAt: NOW + left }] } });
    expect(nextAsk({}, NOW)).toBe(NOW + 300_000);
    expect(nextAsk(at(120_000), NOW)).toBe(NOW + 125_000);
    expect(nextAsk(at(1_000), NOW)).toBe(NOW + 30_000);
    expect(nextAsk(at(-1_000), NOW)).toBe(NOW + 300_000);
  });
});

describe("how it reads", () => {
  test("the most used limit speaks for the program", () => {
    const [program] = programsOf(state([weekly(8), { ...fable, percent: 77 }]), NOW);
    expect(program.top).toMatchObject({ label: "Week · Fable", percent: 77, tone: "working", left: "4d", renews: "renews in 4d 10h" });
    expect(rowTip(program)).toBe("Claude · Week · Fable 77% used, renews in 4d 10h");
    expect(railTip([program])).toBe("Claude 77%");
    expect(worstTone([program, { top: { tone: "blocked" } }])).toBe("blocked");
  });

  test("the mark says how much of the period has passed", () => {
    expect(programsOf(state([weekly(8)]), FRIDAY - 3.5 * DAY)[0].limits[0].passed).toBe(50);
  });

  test("after its renewal an old percent isn't shown as current", () => {
    const [program] = programsOf(state([weekly(95)]), FRIDAY + 1);
    expect(program.top).toMatchObject({ percent: null, tone: null, left: null, renews: "renewed" });
  });

  test("a reading older than 15 minutes is old, and one never made says why", () => {
    expect(programsOf(state([weekly(8)]), NOW + 15 * 60_000)[0].old).toBe(false);
    expect(programsOf(state([weekly(8)]), NOW + 15 * 60_000 + 1)[0].old).toBe(true);
    const [never] = programsOf(keepAnswers({}, { claude: { state: "failed", problem: "Claude didn't answer" } }, NOW), NOW);
    expect([never.old, rowTip(never), railTip([never])]).toEqual([true, "Claude: Claude didn't answer", "Claude –"]);
    expect(popupSize([never]).height).toBeGreaterThan(popupSize([]).height);
  });

  test("the levels and the times", () => {
    expect([74, 75, 89, 90, 100, null].map(toneOf)).toEqual([null, "working", "working", "blocked", "blocked", null]);
    expect([30_000, 59 * 60_000, HOUR, 25 * HOUR].map((left) => shortLeft(NOW + left, NOW))).toEqual(["1m", "59m", "1h", "1d"]);
    expect([30_000, HOUR, 90 * 60_000, 48 * HOUR, 106 * HOUR].map((left) => longLeft(NOW + left, NOW))).toEqual(["1m", "1h", "1h 30m", "2d", "4d 10h"]);
  });

  test("an unknown place is the Agents card", () => {
    expect([undefined, {}, { usage_limits: "nope" }, { usage_limits: "rail" }, { usage_limits: "off" }].map((one) => placeOf(one as never))).toEqual(["agents", "agents", "agents", "rail", "off"]);
  });
});

describe("the notice", () => {
  test("comes once per limit, level and period", () => {
    const at75 = toTell(state([weekly(76), fable]), {}, NOW);
    expect(at75.news).toEqual([{ title: "Claude's weekly limit is at 76%", body: "Renews in 4d 10h", level: "warning" }]);
    expect(toTell(state([weekly(80)]), at75.told, NOW).news).toEqual([]);
    const at90 = toTell(state([weekly(91)]), at75.told, NOW);
    expect(at90.news).toEqual([{ title: "Claude's weekly limit is at 91%", body: "Renews in 4d 10h", level: "error" }]);
    expect(toTell(state([weekly(85)]), at90.told, NOW).news).toEqual([]);
    const next = toTell(state([weekly(76, { resets_at: "2027-01-08T14:00:00Z" })]), at90.told, FRIDAY + DAY);
    expect(next.news).toHaveLength(1);
  });

  test("straight past 90 gives only the second, and a model's limit is named", () => {
    expect(toTell(state([{ ...fable, percent: 95 }]), {}, NOW).news.map((one: { title: string }) => one.title)).toEqual(["Claude's weekly Fable limit is at 95%"]);
  });

  test("a renewal time that moves by seconds is the same period", () => {
    const first = toTell(state([weekly(76)]), {}, NOW);
    expect(toTell(state([weekly(76, { resets_at: "2027-01-01T14:00:31Z" })]), first.told, NOW).news).toEqual([]);
  });

  test("a limit already renewed tells nothing", () => {
    expect(toTell(state([weekly(95)]), {}, FRIDAY + 1).news).toEqual([]);
  });
});

describe("the scripts", () => {
  const ask = async (id: string, program: string | null) => {
    const dir = tempDir();
    const bin = join(dir, "bin");
    mkdirSync(bin);
    mkdirSync(join(dir, "tmp"));
    if (program != null) {
      writeFileSync(join(bin, id), `#!/bin/sh\necho $$ > "${dir}/pid"\n${program}`);
      chmodSync(join(bin, id), 0o755);
    }
    const env = { PATH: `${bin}:/usr/bin:/bin`, TMPDIR: join(dir, "tmp") };
    const answer = await askProgram(id, {
      cwd: dir,
      exec: async (command: string, args: string[], { cwd }: { cwd: string }) => {
        const done = Bun.spawn([command, ...args], { cwd, env, stdout: "pipe", stderr: "pipe" });
        const [stdout, code] = [await new Response(done.stdout).text(), await done.exited];
        return { code, stdout, stderr: "" };
      },
    });
    const pid = program == null ? null : Number(await Bun.file(join(dir, "pid")).text());
    const alive = pid != null && Bun.spawnSync(["kill", "-0", String(pid)], { stderr: "ignore" }).exitCode === 0;
    return { answer, alive, left: readdirSync(join(dir, "tmp")) };
  };

  test("Codex gets its three lines, and is closed on the answer though it would stay open", async () => {
    const reply = JSON.stringify({ id: 2, result: { rateLimits: codexRates } });
    const started = Date.now();
    const { answer, alive, left } = await ask("codex", `read a; echo '{"id":1,"result":{}}'; read b; read c\ncase $c in *rateLimits/read*) printf '%s\\n' '${reply}';; esac\nexec sleep 30\n`);
    expect(answer.limits).toHaveLength(2);
    expect([alive, left]).toEqual([false, []]);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  test("Claude gets the one request, among other lines", async () => {
    const reply = claude([weekly(8)]).stdout.trim();
    const { answer, alive, left } = await ask("claude", `read a; echo '{"type":"system"}'\ncase $a in *get_usage*) printf '%s\\n' '${reply}';; esac\nexec sleep 30\n`);
    expect(answer.limits).toHaveLength(1);
    expect([alive, left]).toEqual([false, []]);
  });

  test("a program that ends without an answer, or isn't there", async () => {
    expect((await ask("claude", "exit 1\n")).answer.problem).toBe("Claude didn't answer");
    expect((await ask("codex", null)).answer).toEqual({ state: "none" });
  });

  test("an exec that fails is a failed reading, and no script reads a credential", async () => {
    expect((await askProgram("claude", { cwd: "/", exec: async () => { throw new Error("timeout"); } })).problem).toBe("Claude didn't answer");
    expect(Object.values(SCRIPTS).join("")).not.toMatch(/security |auth\.json|credentials/);
  });
});
