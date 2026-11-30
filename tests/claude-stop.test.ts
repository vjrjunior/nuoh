import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./helpers";

const { classify, clock, entryText, lastError, projectSlug, resetFrom, stopLine, stopNotice, transcriptFile } = await import("../lib/claude-stop.js");

const fixture = (name: string) => readFileSync(join(repo, "tests/fixtures/claude-stop", `${name}.jsonl`), "utf8");
const NOW = Date.parse("2026-11-18T20:20:00Z");
const local = (month: number, day: number, hour: number, minute = 0) => new Date(2026, month, day, hour, minute).getTime();

describe("where a session's transcript is", () => {
  test("the folder becomes the project's slug, every other character a dash", () => {
    expect(projectSlug("/Users/me/Local Sites/app")).toBe("-Users-me-Local-Sites-app");
    expect(projectSlug("/Users/me/.herdr/worktrees/nuoh/feat-x")).toBe("-Users-me--herdr-worktrees-nuoh-feat-x");
    expect(transcriptFile("/Users/me", "/Users/me/app", "abc-1")).toBe("/Users/me/.claude/projects/-Users-me-app/abc-1.jsonl");
  });
});

describe("the last entry of a transcript", () => {
  test("a recorded usage limit is a limit that resets at the time the entry gives", () => {
    const stop = classify(lastError(fixture("limit")), NOW);
    expect(stop).toEqual({ kind: "limit", at: Date.parse("2026-11-18T20:16:32.955Z"), until: 1795539600 * 1000, text: "You've hit your Fable limit · resets Nov 24 at 2pm (America/Sao_Paulo)" });
  });

  test("without the entry's reset time, the text's own time and zone give the same moment", () => {
    expect(classify(lastError(fixture("limit-text")), NOW)?.until).toBe(1795539600 * 1000);
  });

  test("a computer that slept and a response that stopped arriving are provider errors, to continue at once", () => {
    for (const name of ["asleep", "stopped-arriving"]) {
      const stop = classify(lastError(fixture(name)), NOW);
      expect(stop?.kind).toBe("provider");
      expect(stop?.until).toBe(stop?.at);
    }
  });

  test("an error the person already answered is no stop", () => {
    expect(lastError(fixture("continued"))).toBeNull();
  });

  test("lines that aren't the conversation, or don't parse, are skipped", () => {
    const tail = [fixture("asleep").trim(), '{"type":"system","subtype":"turn_duration"}', '{"type":"file-history-snapshot"}', "{broken"].join("\n");
    expect(classify(lastError(tail), NOW)?.kind).toBe("provider");
    expect(lastError("")).toBeNull();
  });

  test("Overloaded, a 5xx and a 529 are provider errors; other API errors are left alone", () => {
    const entry = (text: string, error?: string) => ({ type: "assistant", isApiErrorMessage: true, error, message: { content: [{ type: "text", text }] }, timestamp: "2026-11-18T20:00:00Z" });
    expect(classify(entry("API Error: Overloaded"), NOW)?.kind).toBe("provider");
    expect(classify(entry("API Error: 503 Service Unavailable"), NOW)?.kind).toBe("provider");
    expect(classify(entry('API Error: 529 {"type":"overloaded_error"}'), NOW)?.kind).toBe("provider");
    expect(classify(entry("API Error: 401 Invalid API key", "authentication_failed"), NOW)).toBeNull();
    expect(classify({ type: "assistant", message: { content: "fine" } }, NOW)).toBeNull();
  });

  test("the old limit message carries its reset as an epoch", () => {
    const entry = { type: "assistant", isApiErrorMessage: true, message: { content: "Claude AI usage limit reached|1795539600" }, timestamp: "2026-11-18T20:00:00Z" };
    expect(classify(entry, NOW)).toMatchObject({ kind: "limit", until: 1795539600 * 1000 });
  });

  test("a message's text joins its text parts", () => {
    expect(entryText({ message: { content: [{ type: "text", text: "a" }, { type: "tool_use" }, { type: "text", text: "b" }] } })).toBe("a\nb");
    expect(entryText({ message: { content: "plain" } })).toBe("plain");
    expect(entryText(null)).toBe("");
  });
});

describe("the reset time in the text", () => {
  const at = Date.parse("2026-11-18T20:16:00Z");

  test("a time alone is its next occurrence in the zone it names", () => {
    expect(resetFrom("resets 2pm (America/Sao_Paulo)", at)).toBe(Date.parse("2026-11-19T17:00:00Z"));
    expect(resetFrom("resets 11:30pm (America/Sao_Paulo)", at)).toBe(Date.parse("2026-11-19T02:30:00Z"));
    expect(resetFrom("resets 9am (Asia/Tokyo)", at)).toBe(Date.parse("2026-11-19T00:00:00Z"));
    expect(resetFrom("resets 12am (UTC)", at)).toBe(Date.parse("2026-11-19T00:00:00Z"));
    expect(resetFrom("resets 12pm (UTC)", at)).toBe(Date.parse("2026-11-19T12:00:00Z"));
  });

  test("a date and a time are that day, in that zone", () => {
    expect(resetFrom("resets Nov 24 at 2:30pm (UTC)", at)).toBe(Date.parse("2026-11-24T14:30:00Z"));
    expect(resetFrom("resets Jan 2 at 1am (UTC)", at)).toBe(Date.parse("2027-01-02T01:00:00Z"));
  });

  test("without a zone the time is this computer's", () => {
    const evening = local(10, 18, 18);
    expect(resetFrom("resets 2:30pm", evening)).toBe(local(10, 19, 14, 30));
    expect(resetFrom("resets Nov 24 at 2pm", evening)).toBe(local(10, 24, 14));
  });

  test("text without a reset gives no time", () => {
    expect(resetFrom("You've hit your limit", at)).toBeNull();
    expect(resetFrom("resets 25pm", at)).toBeNull();
  });
});

describe("how a stop reads", () => {
  const now = local(10, 18, 9);

  test("the clock drops whole minutes and names another day", () => {
    expect(clock(local(10, 18, 14), now)).toBe("2pm");
    expect(clock(local(10, 18, 14, 30), now)).toBe("2:30pm");
    expect(clock(local(10, 18, 0, 5), now)).toBe("12:05am");
    expect(clock(local(10, 24, 14), now)).toBe("Nov 24 at 2pm");
  });

  test("an agent's line says limit and when, or provider error", () => {
    expect(stopLine({ kind: "limit", until: local(10, 18, 14) }, now)).toBe("Limit · resets 2pm");
    expect(stopLine({ kind: "limit", until: null }, now)).toBe("Limit");
    expect(stopLine({ kind: "provider", until: now }, now)).toBe("Provider error");
    expect(stopLine(null, now)).toBeNull();
  });

  test("one toast says where and when, and asks for a click unless every stop was armed by its label", () => {
    const limit = { where: "app › login", kind: "limit", until: local(10, 18, 14), armed: false };
    expect(stopNotice([limit], now)).toEqual({ title: "Claude hit its limit", body: "app › login · resets 2pm. Click to continue at 2pm.", level: "warning", auto: false });
    const error = { where: "nuoh", kind: "provider", until: now, armed: false };
    expect(stopNotice([error], now)?.title).toBe("Claude stopped on a provider error");
    expect(stopNotice([error], now)?.body).toBe("nuoh · provider error. Click to continue.");
    expect(stopNotice([limit, error], now)?.title).toBe("2 Claudes stopped");
    expect(stopNotice([limit, { ...limit, where: "web" }], now)?.title).toBe("2 Claudes hit their limit");
    expect(stopNotice([{ ...limit, armed: true }], now)).toMatchObject({ body: "app › login · resets 2pm. It continues at 2pm on its own.", auto: true });
    expect(stopNotice([], now)).toBeNull();
  });
});
