import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function configHome(): string {
  return process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
}

export function herdrAppHome(): string {
  return process.env.HERDR_APP_HOME || join(configHome(), "herdr-app");
}

export function stateDir(): string {
  return join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "vjr-herdr");
}

export function workflowsDir(): string {
  return join(configHome(), "vjr-herdr/workflows");
}

export function runsDir(): string {
  return join(stateDir(), "workflows");
}

export function worktreesDir(): string {
  const fallback = join(homedir(), ".herdr/worktrees");
  const file = join(herdrAppHome(), "settings.json");
  if (!existsSync(file)) return fallback;
  try {
    const directory = JSON.parse(readFileSync(file, "utf8"))?.worktrees?.directory;
    if (typeof directory !== "string" || !directory.trim()) return fallback;
    const path = directory.trim();
    return path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  } catch {
    return fallback;
  }
}

export function localConfigPath(): string {
  return process.env.VJR_HERDR_CONFIG || join(configHome(), "vjr-herdr/config.json");
}
