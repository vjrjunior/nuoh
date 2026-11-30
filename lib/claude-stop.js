export const STOPS_KEY = "claude.stops";
export const TAIL_LINES = 5;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86400000;
const RESETS = /resets\s+(?:([a-z]{3})[a-z]*\s+(\d{1,2})(?:,?\s+\d{4})?\s+at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s*\(([^)]+)\))?/i;
const OLD_LIMIT = /usage limit reached\|(\d{9,13})/i;
const LIMIT_TEXT = /usage limit reached|hit your .*limit|limit · resets/i;
const PROVIDER_TEXT = /overloaded|API Error: 5\d\d|\b529\b/i;

export function projectSlug(cwd) {
  return String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
}

export function transcriptFile(home, cwd, session) {
  return `${home}/.claude/projects/${projectSlug(cwd)}/${session}.jsonl`;
}

export function entryText(entry) {
  const content = entry?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}

export function lastError(tail) {
  const lines = String(tail ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    let entry;
    try {
      entry = JSON.parse(lines[index]);
    } catch {
      continue;
    }
    if (entry?.type !== "assistant" && entry?.type !== "user") continue;
    return entry.isApiErrorMessage === true ? entry : null;
  }
  return null;
}

function zoneOffset(ms, zone) {
  if (zone) {
    try {
      const parts = {};
      for (const part of new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(ms))) {
        parts[part.type] = part.value;
      }
      const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
      if (Number.isFinite(wall)) return wall - Math.floor(ms / 1000) * 1000;
    } catch {}
  }
  return -new Date(ms).getTimezoneOffset() * 60000;
}

function wallOf(ms, zone) {
  const date = new Date(ms + zoneOffset(ms, zone));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() };
}

function fromWall(year, month, day, hour, minute, zone) {
  const guess = Date.UTC(year, month, day, hour, minute);
  const first = guess - zoneOffset(guess, zone);
  return guess - zoneOffset(first, zone);
}

export function resetFrom(text, at) {
  const match = RESETS.exec(String(text ?? ""));
  if (!match) return null;
  const [, monthName, dayText, hourText, minuteText, half, zoneText] = match;
  if (Number(hourText) < 1 || Number(hourText) > 12) return null;
  const hour = (Number(hourText) % 12) + (half.toLowerCase() === "pm" ? 12 : 0);
  const minute = Number(minuteText ?? 0);
  if (minute > 59) return null;
  const zone = zoneText?.trim() || null;
  const today = wallOf(at, zone);
  if (monthName) {
    const month = MONTHS.indexOf(monthName.toLowerCase());
    if (month < 0) return null;
    let until = fromWall(today.year, month, Number(dayText), hour, minute, zone);
    if (until < at - 180 * DAY) until = fromWall(today.year + 1, month, Number(dayText), hour, minute, zone);
    return until;
  }
  let until = fromWall(today.year, today.month, today.day, hour, minute, zone);
  if (until <= at) until = fromWall(today.year, today.month, today.day + 1, hour, minute, zone);
  return until;
}

function resetOf(entry, text, at) {
  const seconds = entry?.quotaLimits?.resetsAt ?? entry?.apiErrorParams?.rate_limit_info?.resetsAt;
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const old = OLD_LIMIT.exec(text);
  if (old) return old[1].length > 10 ? Number(old[1]) : Number(old[1]) * 1000;
  return resetFrom(text, at);
}

export function classify(entry, now) {
  if (!entry || entry.isApiErrorMessage !== true) return null;
  const text = entryText(entry).trim();
  const at = Date.parse(entry.timestamp ?? "") || now;
  if (entry.error === "rate_limit" || LIMIT_TEXT.test(text)) return { kind: "limit", at, until: resetOf(entry, text, at), text };
  if (entry.error === "server_error" || PROVIDER_TEXT.test(text)) return { kind: "provider", at, until: at, text };
  return null;
}

export function clock(ms, now) {
  const date = new Date(ms);
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const time = `${hours % 12 || 12}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}${hours < 12 ? "am" : "pm"}`;
  const today = new Date(now);
  const sameDay = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
  return sameDay ? time : `${MONTH_NAMES[date.getMonth()]} ${date.getDate()} at ${time}`;
}

export function stopLine(stop, now) {
  if (stop?.kind === "limit") return stop.until ? `Limit · resets ${clock(stop.until, now)}` : "Limit";
  if (stop?.kind === "provider") return "Provider error";
  return null;
}

function continueAt(stops, now) {
  const until = Math.max(...stops.map((stop) => (stop.kind === "limit" && stop.until ? stop.until : 0)));
  return until > now ? ` at ${clock(until, now)}` : "";
}

export function stopNotice(stops, now) {
  if (!stops.length) return null;
  const limits = stops.filter((stop) => stop.kind === "limit").length;
  const count = stops.length;
  const title =
    limits === count
      ? count === 1
        ? "Claude hit its limit"
        : `${count} Claudes hit their limit`
      : limits === 0
        ? count === 1
          ? "Claude stopped on a provider error"
          : `${count} Claudes stopped on a provider error`
        : `${count} Claudes stopped`;
  const where = stops.map((stop) => `${stop.where} · ${stop.kind === "limit" ? (stop.until ? `resets ${clock(stop.until, now)}` : "limit") : "provider error"}`).join(", ");
  const at = continueAt(stops, now);
  const auto = stops.every((stop) => stop.armed);
  const call = auto ? `${count === 1 ? "It continues" : "They continue"}${at || " now"} on ${count === 1 ? "its" : "their"} own.` : `Click to continue${at}.`;
  return { title, body: `${where}. ${call}`, level: "warning", auto };
}
