import { exec } from "herdr";

export const git = (args, cwd) => exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], { cwd });

export const symlinksIn = (entries, cwd) => exec("find", [...entries.map((entry) => `./${entry}`), "-maxdepth", "0", "-type", "l", "-print0"], { cwd });
