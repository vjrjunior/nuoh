export const URGENCY = ["blocked", "done", "working", "idle"];
export const RANK = Object.fromEntries(URGENCY.map((status, index) => [status, URGENCY.length - index]));

export function mostUrgent(statuses) {
  const given = new Set(statuses ?? []);
  return URGENCY.find((status) => given.has(status)) ?? null;
}
