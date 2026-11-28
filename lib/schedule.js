export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"];
export const LATE = "2h";
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const DURATION = /^(\d+)(m|h)$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const KEYS = ["every", "at", "days"];
const DAY_NAMES = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" };
const DUE_MAX = 1000;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function durationMs(text) {
  const match = DURATION.exec(String(text ?? ""));
  if (!match) return null;
  const ms = Number(match[1]) * (match[2] === "h" ? HOUR : MINUTE);
  return ms > 0 ? ms : null;
}

export function checkSchedule(spec) {
  if (!isObject(spec)) return 'schedule must be { "every": "30m" } or { "at": ["09:00"], "days": ["mon"] }';
  for (const key of Object.keys(spec)) if (!KEYS.includes(key)) return `schedule has no field "${key}"`;
  if (spec.every !== undefined) {
    if (spec.at !== undefined || spec.days !== undefined) return "schedule takes every, or at with days, not both";
    const ms = durationMs(spec.every);
    if (!ms || ms > DAY) return "schedule every must be minutes or hours up to a day, like 30m or 2h";
    return null;
  }
  if (!Array.isArray(spec.at) || spec.at.length === 0) return 'schedule needs every, or at with times like ["09:00"]';
  const bad = spec.at.find((time) => !TIME.test(String(time)));
  if (bad !== undefined) return `schedule at: "${bad}" is not a time like 09:00`;
  if (new Set(spec.at).size !== spec.at.length) return "schedule at has a time twice";
  if (spec.days !== undefined) {
    if (!Array.isArray(spec.days) || spec.days.length === 0) return "schedule days must list days, like mon and fri";
    const wrong = spec.days.find((day) => !DAYS.includes(day));
    if (wrong !== undefined) return `schedule days: "${wrong}" is not one of ${DAYS.join(", ")}`;
    if (new Set(spec.days).size !== spec.days.length) return "schedule days has a day twice";
  }
  return null;
}

export function signature(spec) {
  if (!isObject(spec)) return "";
  if (spec.every !== undefined) return `every:${spec.every}`;
  const days = (spec.days ?? DAYS).slice().sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
  return `at:${(spec.at ?? []).slice().sort().join(",")}|${days.join(",")}`;
}

function midnight(ms) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function at(day, time) {
  const date = new Date(day);
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes).getTime();
}

function nextDay(day) {
  const date = new Date(day);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function nextSlot(spec, after) {
  if (checkSchedule(spec)) return null;
  if (spec.every !== undefined) {
    const step = durationMs(spec.every);
    let day = midnight(after);
    for (let tries = 0; tries < 3; tries += 1) {
      const slot = after < day ? day : day + (Math.floor((after - day) / step) + 1) * step;
      if (slot < nextDay(day)) return slot;
      day = nextDay(day);
    }
    return null;
  }
  const times = spec.at.slice().sort();
  const days = spec.days ?? DAYS;
  let day = midnight(after);
  for (let tries = 0; tries < 8; tries += 1) {
    if (days.includes(DAYS[new Date(day).getDay()])) {
      for (const time of times) {
        const slot = at(day, time);
        if (slot > after) return slot;
      }
    }
    day = nextDay(day);
  }
  return null;
}

export function dueSlots(spec, from, to) {
  const slots = [];
  let slot = nextSlot(spec, from);
  while (slot != null && slot <= to && slots.length < DUE_MAX) {
    slots.push(slot);
    slot = nextSlot(spec, slot);
  }
  return slots;
}

export function decide(spec, state, now, late = LATE) {
  const sig = signature(spec);
  if (!state || state.signature !== sig || state.armed == null) {
    return { fire: null, missed: [], state: { armed: nextSlot(spec, now), signature: sig, last: state?.last ?? null } };
  }
  if (now < state.armed) return { fire: null, missed: [], state };
  const due = [state.armed, ...dueSlots(spec, state.armed, now)];
  const newest = due.at(-1);
  const fresh = now - newest <= (durationMs(late) ?? durationMs(LATE));
  const fire = fresh ? newest : null;
  const missed = fresh ? due.slice(0, -1) : due;
  return { fire, missed, state: { armed: nextSlot(spec, now), signature: sig, last: fire ?? state.last ?? null } };
}

function clock(ms) {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function andList(items) {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export function describe(spec) {
  if (checkSchedule(spec)) return "";
  if (spec.every !== undefined) {
    const ms = durationMs(spec.every);
    if (ms % HOUR === 0) return ms === HOUR ? "Every hour" : `Every ${ms / HOUR} hours`;
    return ms === MINUTE ? "Every minute" : `Every ${ms / MINUTE} minutes`;
  }
  const days = (spec.days ?? DAYS).slice().sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
  const times = andList(spec.at.slice().sort());
  const which =
    days.length === 7 ? "Every day" : days.join(",") === WEEKDAYS.join(",") ? "Weekdays" : days.join(",") === "sun,sat" ? "Weekends" : andList(days.map((day) => DAY_NAMES[day]));
  return `${which} at ${times}`;
}

export function slotLabel(ms, now) {
  const day = midnight(ms);
  const today = midnight(now);
  if (day === today) return `today ${clock(ms)}`;
  if (day === nextDay(today)) return `tomorrow ${clock(ms)}`;
  if (ms - now < 7 * DAY && ms > now) return `${DAY_NAMES[DAYS[new Date(ms).getDay()]]} ${clock(ms)}`;
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${clock(ms)}`;
}
