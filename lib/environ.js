import { expandHome, normalPath } from "./paths.js";

const NEXT_VAR = / [A-Za-z_][A-Za-z0-9_]*=/;
const SCRIPT_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/;
const READ = /(?:^|[\s\0])PATH=/;

export function envRead(text) {
  return typeof text === "string" && READ.test(text);
}

export function valueInEnv(text, name) {
  const assigned = `${name}=`;
  let found = null;
  for (const line of String(text ?? "").split(/[\n\0]/)) {
    if (line.startsWith(assigned)) {
      found = line.slice(assigned.length);
      continue;
    }
    const at = line.lastIndexOf(` ${assigned}`);
    if (at < 0) continue;
    const rest = line.slice(at + assigned.length + 1);
    const next = rest.search(NEXT_VAR);
    found = next < 0 ? rest : rest.slice(0, next);
  }
  return found;
}

export function valueInArgv(argv, name) {
  const assigned = `${name}=`;
  const inShell = new RegExp(`(?:^|[\\s;&|(])${name}=(?:'([^']*)'|"([^"]*)"|([^\\s;&|)]+))`, "g");
  let found = null;
  const list = Array.isArray(argv) ? argv : [];
  for (const [index, arg] of list.entries()) {
    if (typeof arg !== "string") continue;
    if (SCRIPT_FLAG.test(list[index - 1] ?? "")) for (const match of arg.matchAll(inShell)) found = match[1] ?? match[2] ?? match[3];
    else if (arg.startsWith(assigned)) found = arg.slice(assigned.length);
  }
  return found;
}

export function ownFolder(value, home, standard) {
  if (typeof value !== "string" || value.trim() === "") return null;
  const path = normalPath(expandHome(value.trim(), home));
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  return path === normalPath(standard) ? null : path;
}

export function varFolder({ env, argv, name, home, standard }) {
  return ownFolder(envRead(env) ? valueInEnv(env, name) : valueInArgv(argv, name), home, standard);
}

export async function readEnv(io, pid) {
  if (!Number.isInteger(pid)) return null;
  try {
    const text = await io.read(`/proc/${pid}/environ`);
    if (typeof text === "string") return text;
  } catch {}
  try {
    const result = await io.exec("ps", ["-E", "-ww", "-o", "command=", "-p", String(pid)]);
    return result?.code === 0 ? result.stdout : null;
  } catch {
    return null;
  }
}

export function withVar(argv, name, value) {
  return value ? ["env", `${name}=${value}`, ...argv] : argv;
}
