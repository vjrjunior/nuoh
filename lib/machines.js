const REBUILT = /^a different core answers there/;

export function parseMachines(result) {
  if (!result || result.code !== 0) return null;
  try {
    const list = JSON.parse(result.stdout ?? "{}").machines;
    return Array.isArray(list) ? list.filter((machine) => machine && typeof machine.name === "string" && !machine.temporary) : null;
  } catch {
    return null;
  }
}

export const isRebuilt = (machine) => machine?.state === "unreachable" && REBUILT.test(machine.why ?? "");

export const loginCommand = (machine) => (machine?.state === "needs_login" ? `hc machine login ${machine.name}` : null);

export const stopsOnLogout = (machine) => machine?.keeps_running_after_logout === false;

export function connectSteps(machine) {
  const add = ["machine", "add", ...(machine.via ? ["--via", machine.target] : [machine.target]), "--name", machine.name];
  if (machine.session) add.push("--session", machine.session);
  return [["machine", "rm", machine.name, "--json"], [...add, "--json"]];
}

export function machineNote(machine, layout) {
  if (loginCommand(machine)) return { text: "needs login", tone: "blocked" };
  if (isRebuilt(machine)) return { text: "rebuilt", tone: "unknown" };
  if (layout === "loading") return { text: "loading…", tone: "unknown" };
  if (machine && machine.state !== "connected") return { text: (machine.state ?? "away").replace(/_/g, " "), tone: "unknown" };
  if (!machine && layout === "unavailable") return { text: "away", tone: "unknown" };
  return null;
}

export function machineGroups(spaces, core, app) {
  const names = new Set();
  for (const space of spaces) if (space.machine != null) names.add(space.machine);
  for (const machine of core ?? []) names.add(machine.name);
  for (const machine of app ?? []) if (machine.name != null && !machine.temporary) names.add(machine.name);
  if (names.size === 0) return null;
  const byName = new Map((core ?? []).map((machine) => [machine.name, machine]));
  const layouts = new Map((app ?? []).map((machine) => [machine.name, machine.layout]));
  const remote = [...names].sort((a, b) => a.localeCompare(b)).map((name) => {
    const machine = byName.get(name) ?? null;
    const layout = layouts.get(name) ?? null;
    return {
      name,
      machine,
      layout,
      spaces: spaces.filter((space) => space.machine === name),
      note: machineNote(machine, layout),
      login: loginCommand(machine),
      rebuilt: isRebuilt(machine),
      warns: stopsOnLogout(machine),
      ready: machine?.state === "connected" && layout !== "loading",
    };
  });
  return [{ name: null, machine: null, layout: layouts.get(null) ?? "ready", spaces: spaces.filter((space) => space.machine == null), note: null, login: null, rebuilt: false, warns: false, ready: true }, ...remote];
}
