import { readFileSync } from "node:fs";
import { dirsOf, linkWorktree, unlinkWorktree } from "../lib/worktree-links.js";

type Result = { code: number; stdout: string; stderr: string };

export const localIo = {
  read(path: string): string | null {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return null;
    }
  },
  run(command: string, args: string[], options: { cwd?: string } = {}): Result {
    const result = Bun.spawnSync([command, ...args], { cwd: options.cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    return { code: result.exitCode ?? 1, stdout: result.stdout.toString(), stderr: result.stderr.toString() };
  },
};

export async function links(command: string, folder: string): Promise<string[]> {
  if (command !== "link" && command !== "unlink") throw new Error("usage: worktree-links.ts link|unlink <worktree>");
  const top = localIo.run("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
  if (top.code !== 0) throw new Error(`${folder} is not in a git repository`);
  const checkout = top.stdout.trim();
  if (!(await dirsOf(localIo, checkout))?.linked) throw new Error(`${checkout} is the main checkout, not a worktree`);
  return command === "link" ? linkWorktree(localIo, checkout) : unlinkWorktree(localIo, checkout);
}

if (import.meta.main) {
  try {
    const [command = "", folder = process.cwd()] = process.argv.slice(2);
    for (const path of await links(command, folder)) console.log(path);
  } catch (error) {
    console.error(`error: ${(error as Error).message}`);
    process.exit(1);
  }
}
