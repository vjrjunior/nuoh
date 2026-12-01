import * as fs from "fs/promises";
import { exec, home, knownAgents, readTextFile } from "herdr";
import { findTranscript, parseSession, sessionFile } from "../../lib/claude.js";
import { REPO_STATE, parseRepoState } from "./logic.js";

export function appIo() {
  return {
    home: () => home(),
    async get(address) {
      try {
        const result = await exec("hc", ["get", address, "--json"]);
        return result.code === 0 ? JSON.parse(result.stdout) : null;
      } catch {
        return null;
      }
    },
    async session(pid) {
      try {
        return parseSession(await readTextFile(sessionFile(home(), pid)));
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
    async transcript(session, cwd) {
      try {
        return (await findTranscript(fs, home(), session, cwd)) !== null;
      } catch {
        return false;
      }
    },
  };
}
