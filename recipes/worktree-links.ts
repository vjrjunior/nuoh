import {
  ALWAYS_LINKED,
  checkoutDirs,
  dirsOf,
  ignoredIn,
  LINK_DROP,
  LINK_MAKE,
  LINK_PROBE,
  LINKS_FILE,
  LINKS_LIST,
  linkable,
  linkList,
  linksToMake,
  linksToRemove,
  linkWorktree,
  parseProbe,
  pathsIn,
  pointsInto,
  unlinkWorktree,
} from "../lib/worktree-links.js";
import { type Copy, exact, pattern, type Recipe } from "./recipe";

const CLASS = "export default class Worktree extends View {";
const HERDR_IMPORT = /^import \{([^}\n]*)\} from "herdr";$/m;
const OPEN_SPACE = '    run("space.new", { folder: path, machine: this.on ?? "", tab: p.tab, argv: p.argv });';
const REMOVE = '    const r = await git(this.repo.main, ["worktree", "remove", ...(force ? ["--force"] : []), this.repo.top], this.on, 600_000);';
const NEEDED = ["exec", "readTextFile"];

const CONSTANTS = { LINKS_LIST, LINKS_FILE, ALWAYS_LINKED, LINK_PROBE, LINK_MAKE, LINK_DROP };
const FUNCTIONS = [pathsIn, linkList, parseProbe, ignoredIn, linkable, linksToMake, pointsInto, linksToRemove, checkoutDirs, dirsOf, linkWorktree, unlinkWorktree];
const IO = "function linkIo(on) {\n  return { read: (path) => readTextFile(path, { on }), run: (command, args, options = {}) => exec(command, args, { ...options, on }) };\n}";

export const LINKS_SOURCE = [
  ...Object.entries(CONSTANTS).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`),
  ...FUNCTIONS.map(String),
  IO,
].join("\n\n");

export const worktreeLinks: Recipe = {
  name: "worktree-links",
  mods: [{ name: "worktree", from: "mods" }],
  apply({ copies }) {
    const worktree = copies.worktree as Copy;
    pattern([worktree], HERDR_IMPORT, (_whole, names) => {
      const listed = names.split(",").map((name) => name.trim()).filter(Boolean);
      return `import { ${[...listed, ...NEEDED.filter((name) => !listed.includes(name))].join(", ")} } from "herdr";`;
    }, 1);
    exact(worktree, CLASS, `${LINKS_SOURCE}\n\n${CLASS}`);
    exact(worktree, OPEN_SPACE, `    try { await linkWorktree(linkIo(this.on), path); } catch {}\n${OPEN_SPACE}`);
    exact(worktree, REMOVE, `    await unlinkWorktree(linkIo(this.on), this.repo.top);\n${REMOVE}`);
  },
};
