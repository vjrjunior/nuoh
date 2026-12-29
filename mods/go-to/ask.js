export const TAIL = 8;
const RULE = /^[\s─━═╌╭╮╰╯│┃|]*$/u;
const FRAME = /^\s*[│┃]\s?|\s*[│┃]\s*$/gu;
const TIMER = /\b\d+(?:\.\d+)?(?:ms|s|m|h)\b/g;
const LEAD = /^answer:\s*/i;

export function requestOf(terminal, seq = null) {
  if (terminal?.state !== "live" || terminal.status !== "blocked") return null;
  const report = terminal.report ?? {};
  const kind = typeof report.kind === "string" && report.kind !== "" ? report.kind : null;
  const msg = typeof report.msg === "string" ? report.msg.replace(/\s+/g, " ").trim() : "";
  return { kind, msg, key: JSON.stringify([kind, msg, terminal.turn ?? null, seq]) };
}

export function questionOf(request, status) {
  if (!request) return status === "done" ? "Finished" : null;
  const text = request.msg.replace(LEAD, "");
  if (text) return text[0].toUpperCase() + text.slice(1);
  return request.kind === "question" ? "Asks you to choose" : "Waits for you";
}

export function tailOf(screen, count = TAIL) {
  return String(screen ?? "")
    .split(/\r?\n/)
    .filter((line) => !RULE.test(line))
    .map((line) => line.replace(FRAME, "").trimEnd())
    .slice(-count);
}

const steady = (lines) => lines.join("\n").replace(TIMER, "~");
export const sameScreen = (a, b) => steady(a) === steady(b);

export function canApprove(request, lines) {
  return request != null && lines != null && lines.length > 0 && (request.kind == null || request.kind === "permission");
}

export async function answer({ address, key, lines, press }, { request, read, send }) {
  if (request()?.key !== key) return "changed";
  const now = await read(address);
  if (now == null) return "unread";
  if (!sameScreen(tailOf(now), lines) || request()?.key !== key) return "changed";
  return (await send(address, press)) ? "sent" : "failed";
}
