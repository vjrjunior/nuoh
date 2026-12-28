import * as fs from "fs/promises";
import { exec, home, knownAgents, readTextFile } from "herdr";
import { claudeFolder, findConfig, findTranscript, parseSession, sessionFile } from "../../lib/claude.js";
import { parseRepoState, REPO_STATE } from "../../lib/repo-base.js";

async function output(command, args) {
  try {
    const result = await exec(command, args);
    return typeof result?.stdout === "string" ? result.stdout : null;
  } catch {
    return null;
  }
}

export function appIo() {
  return {
    home: () => home(),
    read: (path) => readTextFile(path),
    exec: (command, args) => exec(command, args),
    processes: () => output("ps", ["-A", "-o", "pid=,ppid="]),
    lsof: (args) => output("lsof", args),
    elapsed: (pid) => output("ps", ["-o", "etime=", "-p", String(pid)]),
    async firstLine(path) {
      try {
        const result = await exec("head", ["-n", "1", path]);
        return result.code === 0 ? result.stdout : null;
      } catch {
        return null;
      }
    },
    async lastLine(path) {
      try {
        const result = await exec("tail", ["-n", "1", path]);
        return result.code === 0 ? result.stdout : null;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    recent: (root, minutes) => output("find", [root, "-type", "f", "-name", "rollout-*.jsonl", "-mmin", `-${minutes}`]),
    async get(address) {
      try {
        const result = await exec("hc", ["get", address, "--json"]);
        return result.code === 0 ? JSON.parse(result.stdout) : null;
      } catch {
        return null;
      }
    },
    config: (pid, argv) => findConfig({ read: readTextFile, exec }, pid, argv, home()),
    async session(pid, config) {
      try {
        return parseSession(await readTextFile(sessionFile(claudeFolder(config, home()), pid)));
      } catch {
        return null;
      }
    },
    async repoState(folder, on) {
      try {
        const result = await exec("sh", ["-c", REPO_STATE], { cwd: folder, on });
        return result.code === 0 ? parseRepoState(result.stdout) : null;
      } catch {
        return null;
      }
    },
    async agents(on) {
      try {
        return await knownAgents({ on });
      } catch {
        return null;
      }
    },
    async transcript(session, cwd, config) {
      try {
        return (await findTranscript(fs, claudeFolder(config, home()), session, cwd)) !== null;
      } catch {
        return false;
      }
    },
  };
}
