export const USAGE_KEY = "usage.state";
export const POPUP = { role: "limits", width: 300, pad: 12, head: 30, limit: 42, note: 34, foot: 36 };
export const PROGRAMS = [
  { id: "claude", name: "Claude", icon: "icons/claude.svg" },
  { id: "codex", name: "Codex", icon: "icons/codex.svg" },
];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ASK_MS = 5 * MINUTE;
const SOONEST_MS = 30_000;
const AFTER_RENEWAL_MS = 5_000;
const OLD_MS = 15 * MINUTE;
const SAME_PERIOD_MS = HOUR;
const WEEK = 168;
const LEVELS = [
  { at: 90, tone: "blocked" },
  { at: 75, tone: "working" },
];
const PLACES = ["agents", "rail", "off"];

export function placeOf(options) {
  return PLACES.includes(options?.usage_limits) ? options.usage_limits : "agents";
}

const failed = (problem) => ({ state: "failed", problem });
const NONE = { state: "none" };

function parse(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

const numberOr = (value, other) => (typeof value === "number" && Number.isFinite(value) ? value : other);
const words = (text) => String(text).replaceAll("_", " ").trim().slice(0, 40);
const saying = (message) => String(message).replace(/\s+/g, " ").trim().slice(0, 120);

function answered(limits, plan) {
  return limits.length ? { state: "ok", plan: typeof plan === "string" ? words(plan) : null, limits } : NONE;
}

function claudeHours({ kind, group }) {
  const text = `${kind} ${group}`;
  if (/week|seven_day/.test(text)) return WEEK;
  return /session|five_hour|hour/.test(text) ? 5 : null;
}

function claudeLimit(one) {
  const percent = numberOr(one?.percent_precise, numberOr(one?.percent, null));
  if (percent == null) return null;
  const hours = claudeHours(one);
  const scope = one.scope?.model?.display_name ?? one.scope?.surface?.display_name ?? one.scope_key ?? null;
  const at = Date.parse(one.resets_at ?? "");
  return { id: [one.kind, one.scope_key ?? scope].filter(Boolean).join(":"), hours, name: hours == null ? words(one.kind) : null, scope: scope == null ? null : words(scope), percent: Math.round(percent), resetsAt: Number.isNaN(at) ? null : at };
}

function readClaude(message) {
  const response = message?.response;
  if (response?.subtype === "error") return failed(`Claude said: ${saying(response.error)}`);
  const usage = response?.response;
  if (!usage || typeof usage !== "object") return failed("Claude's answer wasn't understood");
  if (usage.rate_limits_available === false) return NONE;
  const rates = usage.rate_limits;
  if (!rates || typeof rates !== "object") return failed("Claude couldn't read its limits");
  const limits = (Array.isArray(rates.limits) ? rates.limits : []).map(claudeLimit).filter(Boolean);
  for (const [kind, hours] of [["five_hour", 5], ["seven_day", WEEK]]) {
    if (limits.some((limit) => limit.hours === hours)) continue;
    const limit = rates[kind] ? claudeLimit({ kind, percent: rates[kind].utilization, percent_precise: rates[kind].utilization_precise, resets_at: rates[kind].resets_at }) : null;
    if (limit) limits.push(limit);
  }
  return answered(limits.sort((a, b) => (a.hours ?? Infinity) - (b.hours ?? Infinity)), usage.subscription_type);
}

function codexLimits(rates, scope) {
  return ["primary", "secondary"].flatMap((which) => {
    const one = rates?.[which];
    const percent = numberOr(one?.usedPercent, null);
    if (percent == null) return [];
    const minutes = numberOr(one.windowDurationMins, null);
    const at = numberOr(one.resetsAt, null);
    return [{ id: [scope, which].filter(Boolean).join(":"), hours: minutes == null ? null : minutes / 60, name: minutes == null ? which : null, scope, percent: Math.round(percent), resetsAt: at == null ? null : at * 1000 }];
  });
}

function readCodex(message) {
  if (message?.error) {
    const said = String(message.error.message ?? "");
    return /authentication required|not (logged|signed) in/i.test(said) ? NONE : failed(`Codex said: ${saying(said)}`);
  }
  const result = message?.result;
  if (!result?.rateLimits) return failed("Codex's answer wasn't understood");
  const main = result.rateLimits;
  const others = Object.values(result.rateLimitsByLimitId ?? {}).filter((one) => one && one.limitId !== main.limitId);
  return answered([...codexLimits(main, null), ...others.flatMap((one) => codexLimits(one, words(one.limitName ?? one.limitId ?? "other")))], main.planType);
}

const READERS = { claude: readClaude, codex: readCodex };
export const NOT_INSTALLED = 127;

export function readAnswer(id, result) {
  const { name } = PROGRAMS.find((program) => program.id === id);
  if (result?.code === NOT_INSTALLED) return NONE;
  const text = String(result?.stdout ?? "").trim();
  if (!text) return failed(`${name} didn't answer`);
  const message = parse(text);
  return message ? READERS[id](message) : failed(`${name}'s answer wasn't understood`);
}

export function keepAnswers(state, answers, now) {
  const next = {};
  for (const { id } of PROGRAMS) {
    const answer = answers[id];
    if (answer?.state === "ok") next[id] = { plan: answer.plan, limits: answer.limits, readAt: now, problem: null };
    else if (answer?.state === "failed") next[id] = { plan: null, limits: [], readAt: null, ...(state?.[id] ?? {}), problem: answer.problem };
    else if (!answer && state?.[id]) next[id] = state[id];
  }
  return next;
}

export function toneOf(percent) {
  return LEVELS.find((level) => percent != null && percent >= level.at)?.tone ?? null;
}

function span(hours) {
  if (hours === WEEK) return { label: "Week", phrase: "weekly" };
  if (hours % 24 === 0) return { label: `${hours / 24} days`, phrase: `${hours / 24}-day` };
  const count = Math.round(hours * 10) / 10;
  return { label: count === 1 ? "1 hour" : `${count} hours`, phrase: `${count}-hour` };
}

const labelOf = (limit) => [limit.hours == null ? limit.name : span(limit.hours).label, limit.scope].filter(Boolean).join(" · ");
const phraseOf = (limit) => [limit.hours == null ? limit.name : span(limit.hours).phrase, limit.scope, "limit"].filter(Boolean).join(" ");

export function shortLeft(at, now) {
  const minutes = Math.max(1, Math.ceil((at - now) / MINUTE));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export function longLeft(at, now) {
  const minutes = Math.max(1, Math.ceil((at - now) / MINUTE));
  const hours = Math.floor(minutes / 60);
  const parts = hours >= 24 ? [[Math.floor(hours / 24), "d"], [hours % 24, "h"]] : [[hours, "h"], [minutes % 60, "m"]];
  return parts.filter(([count]) => count > 0).map(([count, unit]) => `${count}${unit}`).join(" ");
}

const renewed = (limit, now) => limit.resetsAt != null && limit.resetsAt <= now;

function limitView(limit, now) {
  const over = renewed(limit, now);
  const percent = over ? null : limit.percent;
  const left = limit.resetsAt == null || over ? null : limit.resetsAt - now;
  const passed = left == null || !limit.hours ? null : 100 - (left / (limit.hours * HOUR)) * 100;
  return {
    id: limit.id,
    label: labelOf(limit),
    percent,
    tone: toneOf(percent),
    passed: passed == null || passed < 0 ? null : Math.round(passed),
    left: left == null ? null : shortLeft(limit.resetsAt, now),
    renews: over ? "renewed" : left == null ? null : `renews in ${longLeft(limit.resetsAt, now)}`,
  };
}

export function programsOf(state, now) {
  return PROGRAMS.filter(({ id }) => state?.[id]).map(({ id, name, icon }) => {
    const { plan, limits = [], readAt, problem } = state[id];
    const views = limits.map((limit) => limitView(limit, now));
    const top = views.reduce((most, one) => (most == null || (one.percent ?? -1) > (most.percent ?? -1) ? one : most), null);
    return { id, name, icon, plan, problem, readAt, old: readAt == null || now - readAt > OLD_MS, limits: views, top };
  });
}

export const percentText = (percent) => (percent == null ? "–" : `${percent}%`);

export function rowTip({ name, top, problem }) {
  if (!top) return `${name}: ${problem}`;
  return [`${name} · ${top.label} ${percentText(top.percent)} used`, top.renews].filter(Boolean).join(", ");
}

export function railTip(programs) {
  return programs.map(({ name, top }) => `${name} ${percentText(top?.percent)}`).join(" · ");
}

export function worstTone(programs) {
  const tones = programs.map(({ top }) => top?.tone);
  return LEVELS.find(({ tone }) => tones.includes(tone))?.tone ?? null;
}

export function popupSize(programs) {
  const { width, pad, head, limit, note, foot } = POPUP;
  const rows = programs.reduce((sum, one) => sum + head + one.limits.length * limit + (one.problem ? note : 0), 0);
  return { width, height: Math.min(560, pad + rows + foot) };
}

export function nextAsk(state, now) {
  const renewals = PROGRAMS.flatMap(({ id }) => state?.[id]?.limits ?? [])
    .filter((limit) => limit.resetsAt > now)
    .map((limit) => limit.resetsAt + AFTER_RENEWAL_MS);
  return Math.max(now + SOONEST_MS, Math.min(now + ASK_MS, ...renewals));
}

export function toTell(state, told, now) {
  const kept = Object.fromEntries(Object.entries(told).filter(([, one]) => one?.resetsAt == null || one.resetsAt + SAME_PERIOD_MS > now));
  const news = [];
  for (const { id, name } of PROGRAMS) {
    for (const limit of state?.[id]?.limits ?? []) {
      const level = LEVELS.find(({ at }) => limit.percent >= at);
      const key = `${id}:${limit.id}`;
      const last = kept[key];
      const same = last && (last.resetsAt == null || limit.resetsAt == null || limit.resetsAt - last.resetsAt < SAME_PERIOD_MS);
      if (!level) {
        if (last && (!same || limit.resetsAt == null)) delete kept[key];
        continue;
      }
      if (renewed(limit, now) || (same && last.level >= level.at)) continue;
      kept[key] = { level: level.at, resetsAt: limit.resetsAt };
      news.push({
        title: `${name}'s ${phraseOf(limit)} is at ${limit.percent}%`,
        ...(limit.resetsAt == null ? {} : { body: `Renews in ${longLeft(limit.resetsAt, now)}` }),
        level: level.at === LEVELS[0].at ? "error" : "warning",
      });
    }
  }
  return { news, told: kept };
}
