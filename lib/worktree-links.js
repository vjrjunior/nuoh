export const LINKS_LIST = ".worktreelinks";
export const LINKS_FILE = "worktree-links";
export const ALWAYS_LINKED = ["node_modules"];

export const LINK_PROBE = [
  "main=$1; top=$2; shift 2",
  "for p; do",
  '  m=0; [ -e "$main/$p" ] && m=1',
  '  at="$top/$p"; l=""',
  '  if [ -L "$at" ]; then s=link; l=$(readlink "$at")',
  '  elif [ -e "$at" ]; then s=taken',
  '  elif [ -d "${at%/*}" ]; then s=free',
  "  else s=nowhere; fi",
  '  printf "%s\\t%s\\t%s\\n" "$m" "$s" "$l"',
  "done",
].join("\n");

export const LINK_MAKE = [
  "main=$1; top=$2; record=$3; shift 3",
  "for p; do",
  '  at="$top/$p"',
  '  if [ -e "$at" ] || [ -L "$at" ]; then continue; fi',
  '  printf "%s\\n" "$p" >> "$record" && ln -s "$main/$p" "$at" && printf "%s\\n" "$p"',
  "done",
  "exit 0",
].join("\n");

export const LINK_DROP = ['for at; do', '  if [ -L "$at" ]; then rm -f "$at" || exit 1; fi', "done"].join("\n");

export function pathsIn(text) {
  const paths = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const path = line.trim().replace(/^(\.\/)+/, "").replace(/\/+$/, "");
    if (!path || path.startsWith("#") || path.startsWith("/") || /[\u0000-\u001f\u007f]/.test(path)) continue;
    if (path.split("/").some((part) => !part || part === "." || part === ".." || part === ".git")) continue;
    if (!paths.includes(path)) paths.push(path);
  }
  return paths;
}

export function linkList(text) {
  return [...new Set([...ALWAYS_LINKED, ...pathsIn(text)])];
}

export function parseProbe(paths, stdout) {
  const text = String(stdout ?? "").replace(/\n$/, "");
  const lines = text === "" ? [] : text.split("\n");
  const found = new Map();
  if (lines.length !== paths.length) return found;
  paths.forEach((path, i) => {
    const [inMain, state, ...target] = lines[i].split("\t");
    found.set(path, { inMain: inMain === "1", state, target: target.join("\t") });
  });
  return found;
}

export function ignoredIn(stdout) {
  return new Set(String(stdout ?? "").split("\n").filter(Boolean));
}

export function linkable(paths, probe) {
  return paths.filter((path) => probe.get(path)?.inMain === true && probe.get(path)?.state === "free");
}

export function linksToMake(paths, probe, ignored) {
  return linkable(paths, probe).filter((path) => ignored.has(path));
}

export function pointsInto(target, main) {
  const root = String(main ?? "").replace(/\/+$/, "");
  return root !== "" && String(target ?? "").startsWith(`${root}/`);
}

export function linksToRemove(paths, probe, main) {
  return paths.filter((path) => probe.get(path)?.state === "link" && pointsInto(probe.get(path)?.target, main));
}

export function checkoutDirs(stdout) {
  const [common = "", gitDir = ""] = String(stdout ?? "").split("\n").map((line) => line.trim());
  if (!common.startsWith("/") || !gitDir.startsWith("/")) return null;
  return { main: common.endsWith("/.git") ? common.slice(0, -"/.git".length) : common, gitDir, linked: gitDir !== common };
}

export async function dirsOf(io, top) {
  const found = await io.run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir"], { cwd: top });
  return found.code === 0 ? checkoutDirs(found.stdout) : null;
}

export async function linkWorktree(io, top) {
  const dirs = await dirsOf(io, top);
  if (!dirs?.linked) return [];
  const paths = linkList(await io.read(`${dirs.main}/${LINKS_LIST}`));
  const probe = parseProbe(paths, (await io.run("sh", ["-c", LINK_PROBE, "sh", dirs.main, top, ...paths])).stdout);
  const candidates = linkable(paths, probe);
  if (candidates.length === 0) return [];
  const check = await io.run("git", ["-c", "core.quotePath=false", "check-ignore", "--", ...candidates], { cwd: top });
  if (check.code !== 0 && check.code !== 1) throw new Error(String(check.stderr ?? "").trim() || "git check-ignore failed.");
  const wanted = linksToMake(candidates, probe, ignoredIn(check.stdout));
  if (wanted.length === 0) return [];
  const made = await io.run("sh", ["-c", LINK_MAKE, "sh", dirs.main, top, `${dirs.gitDir}/${LINKS_FILE}`, ...wanted]);
  return String(made.stdout ?? "").split("\n").filter(Boolean);
}

export async function unlinkWorktree(io, top) {
  const dirs = await dirsOf(io, top);
  if (!dirs?.linked) return [];
  const recorded = pathsIn(await io.read(`${dirs.gitDir}/${LINKS_FILE}`));
  if (recorded.length === 0) return [];
  const probe = parseProbe(recorded, (await io.run("sh", ["-c", LINK_PROBE, "sh", dirs.main, top, ...recorded])).stdout);
  const links = linksToRemove(recorded, probe, dirs.main);
  if (links.length === 0) return [];
  const dropped = await io.run("sh", ["-c", LINK_DROP, "sh", ...links.map((path) => `${top}/${path}`)]);
  if (dropped.code !== 0) throw new Error(String(dropped.stderr ?? "").trim() || "Couldn't remove the links to the main checkout.");
  return links;
}
