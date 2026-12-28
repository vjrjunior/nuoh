import { exec } from "herdr";

const SEND_MS = 120000;

const machineOf = (address) => (address.includes("/") ? address.slice(0, address.indexOf("/")) : null);

export function agentsAt({ agents, panes, on, root, topOf }) {
  return agents
    .filter((agent) => {
      const cwd = panes.find((pane) => pane.pane === agent.pane)?.cwd;
      return Boolean(cwd) && machineOf(agent.address) === (on ?? null) && topOf(cwd) === root;
    })
    .sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
}

export function pickAgent(list, { chosen = null, tab = null } = {}) {
  return list.find((agent) => agent.address === chosen) ?? list.find((agent) => agent.tab === tab) ?? list[0] ?? null;
}

export async function sendTo(agent, text, what) {
  if (agent.status === "blocked") throw new Error(`It is waiting for your answer, and the ${what} would answer it. Answer it first.`);
  const result = await exec("hc", ["send", "--", agent.address, text], { timeout: SEND_MS });
  if (result.code !== 0) throw new Error((result.stderr || result.stdout).trim().split("\n").at(-1) || "The terminal didn't take them");
}
