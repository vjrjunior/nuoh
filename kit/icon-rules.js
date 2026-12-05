export const RULE_PARTS = 2;

export const LANGUAGE_RULES = [
  { path: /(^|\/)\.github\/workflows\/.+\.ya?ml$/, language: "github-actions-workflow" },
  { path: /(^|\/)\.ssh\/config$/, language: "ssh_config" },
  { path: /(^|\/)requirements\/[^/]+\.(txt|in)$/, language: "pip-requirements" },
  { path: /(^|\/)constraints\/[^/]+\.txt$/, language: "pip-requirements" },
  { name: /^(compose\..+|.*docker.*compose.*)\.ya?ml$/, language: "dockercompose" },
  { name: /^((requirements|.+[-_]requirements|requirements[-_].+)\.(txt|in)|(constraints|.+[-_]constraints|constraints[-_].+)\.txt)$/, language: "pip-requirements" },
  { name: /^sshd?_config$/, language: "ssh_config" },
  { name: /.\.(service|socket|timer|mount|automount)$/, language: "systemd-unit-file" },
];

export const LANGUAGES = [...new Set(LANGUAGE_RULES.map((rule) => rule.language))];

const LIGHT = "_light";

function bareFolder(name) {
  const wrapped = /^__(.+)__$/.exec(name);
  if (wrapped) return wrapped[1];
  return /^[._-]./.test(name) ? name.slice(1) : name;
}

export function bareKey(key) {
  const cut = key.indexOf("/");
  return cut === -1 ? bareFolder(key) : `${bareFolder(key.slice(0, cut))}${key.slice(cut)}`;
}

export function openIcon(icon) {
  return icon.endsWith(LIGHT) ? `${icon.slice(0, -LIGHT.length)}-open${LIGHT}` : `${icon}-open`;
}

const own = (names, key) => (names && Object.hasOwn(names, key) ? names[key] : undefined);

export function iconFor(table, path, { dir = false, open = false, light = false } = {}) {
  const parts = String(path).toLowerCase().split("/").filter(Boolean);
  const name = parts.at(-1) ?? "";
  const kind = dir ? "folderNames" : "fileNames";
  const find = (names, key) => (light ? own(table.light?.[names], key) : undefined) ?? own(table[names], key);
  const named = (key) => find(kind, key) ?? (dir ? find(kind, bareKey(key)) : undefined);
  const spoken = (key, text) => {
    const rule = dir ? null : LANGUAGE_RULES.find((one) => one[key]?.test(text));
    return rule ? find("languageIds", rule.language) : undefined;
  };
  let icon;
  for (let from = Math.max(0, parts.length - RULE_PARTS); from < parts.length - 1 && !icon; from += 1) icon = named(parts.slice(from).join("/"));
  icon ??= spoken("path", parts.join("/"));
  icon ??= named(name);
  icon ??= spoken("name", name);
  for (let dot = name.indexOf("."); !dir && !icon && dot !== -1; dot = name.indexOf(".", dot + 1)) icon = find("fileExtensions", name.slice(dot + 1));
  icon ??= dir ? table.folder : table.file;
  return dir && open ? openIcon(icon) : icon;
}
