export const LEASE_MS = 30000;
export const FRESH_MS = 60 * 60 * 1000;
export const LATE_MS = 24 * 60 * 60 * 1000;
export const POSTED_KEEP = 300;

export function holds(held, me, now) {
  return !held || held.owner === me || !(held.until > now);
}

export function takeLease(held, me, now) {
  return holds(held, me, now) ? { owner: me, until: now + LEASE_MS } : null;
}

export function sortNotices(notices, posted, now) {
  const seen = new Set(posted);
  const show = [];
  const late = [];
  const old = [];
  for (const notice of notices) {
    if (!notice?.id || seen.has(notice.id)) continue;
    seen.add(notice.id);
    const age = now - (notice.at ?? 0);
    if (age <= FRESH_MS) show.push(notice);
    else if (age <= LATE_MS) late.push(notice);
    else old.push(notice);
  }
  show.sort((a, b) => a.at - b.at);
  return { show, late, old };
}

export function remember(posted, ids) {
  return [...posted.filter((id) => !ids.includes(id)), ...ids].slice(-POSTED_KEEP);
}

export function lateNotice(late) {
  const titles = [...new Set(late.map((notice) => notice.title))];
  return {
    title: late.length === 1 ? late[0].title : `${late.length} workflow notifications`,
    body: late.length === 1 ? `${late[0].body}\n(sent while Herdr was closed)` : `Sent while Herdr was closed: ${titles.join(", ")}`,
    level: "info",
  };
}

export function noticeFiles(paths, runs) {
  const prefix = `${runs}/`;
  return [...new Set(paths.filter((path) => path.startsWith(prefix) && path.endsWith("/notices.json")))];
}
