const MAC_KEYS = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };
const NAMED = { left: "←", right: "→", up: "↑", down: "↓", enter: "↵" };

export function keyLabel(key, platform) {
  if (!key) return null;
  const parts = key.split("-");
  let last = parts.pop();
  if (last === "") {
    parts.pop();
    last = "-";
  }
  last = NAMED[last] ?? last.toUpperCase();
  if (platform === "macos") return `${parts.map((part) => MAC_KEYS[part] ?? part).join("")}${last}`;
  return [...parts.map((part) => part[0].toUpperCase() + part.slice(1)), last].join("+");
}

export function hint(label, key, platform) {
  const shown = keyLabel(key, platform);
  return shown ? `${label}  ${shown}` : label;
}

export function keyFor(bindings, actions) {
  for (const action of actions) {
    const found = (bindings ?? []).find((binding) => binding.action === action);
    if (found) return found.keys;
  }
  return null;
}
