export const READ_LAYOUT = 'printf "%s\\n" "$1" | hc connect';
export const READ_MS = 5000;

export function onMachine(id) {
  const cut = String(id).indexOf("/");
  return cut > 0 ? { machine: id.slice(0, cut), id: id.slice(cut + 1) } : { machine: null, id: String(id) };
}

export function layoutRequest(machine) {
  return JSON.stringify({ jsonrpc: "2.0", id: 1, method: "doc.get", params: { name: "herdr-app", ...(machine ? { on: machine } : {}) } });
}

export function treeOf(stdout, tab) {
  for (const line of String(stdout ?? "").split("\n")) {
    if (!line.trim()) continue;
    const reply = JSON.parse(line);
    if (reply.id !== 1) continue;
    const tabs = (reply.result?.value?.spaces ?? []).flatMap((space) => space.tabs ?? []);
    return tabs.find((found) => found.id === tab)?.root ?? null;
  }
  return null;
}

export function panesIn(node) {
  return node.children ? node.children.flatMap(panesIn) : [node.id];
}

export function evenWeights(node) {
  const children = node.children ?? [];
  const own = children.length > 1 ? children.map((child) => ({ id: child.id, weight: panesIn(child).length })) : [];
  return [...own, ...children.flatMap(evenWeights)];
}

export async function equalizePanes(io, pane) {
  const tab = io.panes().find((shown) => shown.pane === pane)?.tab;
  if (!tab) return false;
  const at = onMachine(tab);
  let tree = null;
  try {
    tree = treeOf(await io.read(layoutRequest(at.machine)), at.id);
  } catch {}
  const shown = io.panes().filter((other) => other.tab === tab);
  const ids = shown.map((other) => onMachine(other.pane).id).sort();
  if (!tree || panesIn(tree).sort().join() !== ids.join()) {
    io.notify({ title: "Couldn't equalize the panes", body: tree ? "The tab changed meanwhile. Try again." : "Herdr's layout couldn't be read.", level: "error" });
    return false;
  }
  for (const { id, weight } of evenWeights(tree)) io.run("layout.resize", { id: at.machine ? `${at.machine}/${id}` : id, weight });
  const zoomed = shown.find((other) => other.zoomed);
  if (zoomed) io.run("pane.zoom", { pane: zoomed.pane });
  return true;
}
