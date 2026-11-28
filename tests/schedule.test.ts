import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/New_York";
});
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const { checkSchedule, DAY, decide, describe: describeSchedule, dueSlots, durationMs, HOUR, MINUTE, nextSlot, signature, slotLabel } = await import("../lib/schedule.js");

const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const WEEKDAYS = { at: ["09:00"], days: ["mon", "tue", "wed", "thu", "fri"] };

describe("checking a schedule", () => {
  test("takes every, or at with days", () => {
    expect(checkSchedule({ every: "30m" })).toBeNull();
    expect(checkSchedule({ every: "24h" })).toBeNull();
    expect(checkSchedule(WEEKDAYS)).toBeNull();
    expect(checkSchedule({ at: ["09:00", "14:30"] })).toBeNull();
    expect(checkSchedule({ every: "0m" })).toContain("minutes or hours");
    expect(checkSchedule({ every: "25h" })).toContain("up to a day");
    expect(checkSchedule({ every: "30m", at: ["09:00"] })).toContain("not both");
    expect(checkSchedule({ at: [] })).toContain("needs every");
    expect(checkSchedule({ at: ["9:00"] })).toContain('"9:00" is not a time');
    expect(checkSchedule({ at: ["09:00", "09:00"] })).toContain("twice");
    expect(checkSchedule({ at: ["09:00"], days: ["monday"] })).toContain('"monday" is not one of');
    expect(checkSchedule({ at: ["09:00"], when: 1 })).toContain('no field "when"');
    expect(checkSchedule("daily")).toContain("must be");
    expect(durationMs("2h")).toBe(2 * HOUR);
  });

  test("says when it runs, in words", () => {
    expect(describeSchedule({ every: "30m" })).toBe("Every 30 minutes");
    expect(describeSchedule({ every: "1h" })).toBe("Every hour");
    expect(describeSchedule({ every: "2h" })).toBe("Every 2 hours");
    expect(describeSchedule(WEEKDAYS)).toBe("Weekdays at 09:00");
    expect(describeSchedule({ at: ["14:00", "09:00"] })).toBe("Every day at 09:00 and 14:00");
    expect(describeSchedule({ at: ["10:00"], days: ["sat", "sun"] })).toBe("Weekends at 10:00");
    expect(describeSchedule({ at: ["10:00"], days: ["wed", "mon"] })).toBe("Mon and Wed at 10:00");
  });
});

describe("slots", () => {
  test("weekdays at 09:00 skip the weekend", () => {
    expect(nextSlot(WEEKDAYS, local(2026, 11, 27, 9, 0))).toBe(local(2026, 11, 30, 9));
    expect(nextSlot(WEEKDAYS, local(2026, 11, 30, 8, 59))).toBe(local(2026, 11, 30, 9));
    expect(nextSlot({ at: ["14:00", "09:00"] }, local(2026, 11, 30, 10))).toBe(local(2026, 11, 30, 14));
  });

  test("every n minutes counts from midnight and starts again at the next one", () => {
    expect(nextSlot({ every: "30m" }, local(2026, 11, 30, 10, 5))).toBe(local(2026, 11, 30, 10, 30));
    expect(nextSlot({ every: "30m" }, local(2026, 11, 30, 10, 30))).toBe(local(2026, 11, 30, 11));
    expect(nextSlot({ every: "7h" }, local(2026, 11, 30, 22))).toBe(local(2026, 12, 1, 0));
    expect(dueSlots({ every: "30m" }, local(2026, 11, 30, 10), local(2026, 11, 30, 11, 15))).toEqual([local(2026, 11, 30, 10, 30), local(2026, 11, 30, 11)]);
  });

  test("a clock change keeps the slots on the wall clock", () => {
    expect(nextSlot({ at: ["09:00"] }, local(2026, 3, 7, 10))).toBe(local(2026, 3, 8, 9));
    expect(new Date(nextSlot({ at: ["09:00"] }, local(2026, 3, 7, 10)) as number).getHours()).toBe(9);
    expect(nextSlot({ at: ["09:00"] }, local(2026, 11, 1, 10))).toBe(local(2026, 11, 2, 9));
    expect(nextSlot({ every: "1h" }, local(2026, 3, 8, 0, 30))).toBeGreaterThan(local(2026, 3, 8, 0, 30));
  });

  test("a slot reads as today, tomorrow, a weekday or a date", () => {
    const now = local(2026, 11, 30, 8);
    expect(slotLabel(local(2026, 11, 30, 9), now)).toBe("today 09:00");
    expect(slotLabel(local(2026, 12, 1, 9), now)).toBe("tomorrow 09:00");
    expect(slotLabel(local(2026, 12, 3, 9), now)).toBe("Thu 09:00");
    expect(slotLabel(local(2026, 12, 20, 9), now)).toBe("2026-12-20 09:00");
  });
});

describe("deciding", () => {
  const now = () => local(2026, 11, 30, 8);

  test("a new or changed schedule is armed without firing", () => {
    const first = decide(WEEKDAYS, null, now());
    expect(first).toEqual({ fire: null, missed: [], state: { armed: local(2026, 11, 30, 9), signature: signature(WEEKDAYS), last: null } });
    const changed = decide({ at: ["10:00"] }, first.state, now());
    expect(changed.fire).toBeNull();
    expect(changed.state.armed).toBe(local(2026, 11, 30, 10));
    expect(decide(WEEKDAYS, first.state, now() + MINUTE)).toEqual({ fire: null, missed: [], state: first.state });
  });

  test("a slot fires when it comes, even a little late, and arms the next", () => {
    const armed = decide(WEEKDAYS, null, now()).state;
    const due = decide(WEEKDAYS, armed, local(2026, 11, 30, 9, 1));
    expect(due.fire).toBe(local(2026, 11, 30, 9));
    expect(due.missed).toEqual([]);
    expect(due.state).toEqual({ armed: local(2026, 12, 1, 9), signature: armed.signature, last: local(2026, 11, 30, 9) });
    expect(decide(WEEKDAYS, armed, local(2026, 11, 30, 10, 30)).fire).toBe(local(2026, 11, 30, 9));
  });

  test("past the late limit a slot is missed; a long gap runs the newest slot once and counts the rest", () => {
    const armed = decide(WEEKDAYS, null, now()).state;
    const lateDay = decide(WEEKDAYS, armed, local(2026, 11, 30, 12));
    expect(lateDay.fire).toBeNull();
    expect(lateDay.missed).toEqual([local(2026, 11, 30, 9)]);
    expect(lateDay.state.armed).toBe(local(2026, 12, 1, 9));
    const half = decide({ every: "30m" }, null, local(2026, 11, 30, 9, 50)).state;
    const back = decide({ every: "30m" }, half, local(2026, 11, 30, 12, 10));
    expect(back.fire).toBe(local(2026, 11, 30, 12));
    expect(back.missed).toHaveLength(4);
    const week = decide(WEEKDAYS, armed, now() + 7 * DAY + 4 * HOUR);
    expect(week.fire).toBeNull();
    expect(week.missed).toHaveLength(6);
    expect(decide(WEEKDAYS, armed, local(2026, 11, 30, 9, 30), "15m").fire).toBeNull();
  });
});
