import { holding, matches, readTarget } from "../../lib/find-files.js";

export const RECENT_KEY = "go-to-file.recent";
export const RECENTS = 30;
export const PLACES = 50;
export const SHOWN = 100;

export function remember(all, place, path) {
  const { [place]: before = [], ...others } = all ?? {};
  const kept = Object.entries(others).slice(-(PLACES - 1));
  return Object.fromEntries([...kept, [place, [path, ...before.filter((other) => other !== path)].slice(0, RECENTS)]]);
}

export function recentIn(all, place, files) {
  const there = new Set(files);
  return (all?.[place] ?? []).filter((path) => there.has(path));
}

export function listFor(files, recent, typed) {
  const { text, line, column } = readTarget(typed);
  if (!text) return { paths: recent, recent: true, line, column };
  const lately = holding(recent, text);
  const taken = new Set(lately);
  const others = matches(files, text, SHOWN + lately.length).filter((path) => !taken.has(path));
  return { paths: [...lately, ...others].slice(0, SHOWN), recent: false, line, column };
}
