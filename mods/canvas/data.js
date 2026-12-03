import { exec, panes, readTextFile, shared, spaces, window } from "herdr";
import { PLACES_KEY, readPlaces } from "../../lib/checkouts.js";
import { folderOf } from "../../lib/paths.js";
import { BOARD_FOLDER, boardsOf, parseFileList, repoLabel, withRecent } from "./logic.js";
import { viewState } from "./state.js";

const REPOS_MS = 60 * 1000;
const GIT_MS = 10 * 1000;

async function git(args, cwd) {
  const result = await exec("git", args, { cwd, timeout: GIT_MS }).catch(() => null);
  return result && result.code === 0 ? result.stdout : null;
}

async function present(file) {
  try {
    return (await readTextFile(file)) != null;
  } catch {
    return false;
  }
}

async function boardFolder(root) {
  return parseFileList(await git(["ls-files", "-z", "--cached", "--others", "--", `${BOARD_FOLDER}/*.canvas`], root));
}

export const withData = (Base) =>
  class extends Base {
    initData() {
      this.repos = [];
      this.boards = [];
      this.spaceRepos = {};
      this.folderRepos = {};
      this.gone = new Set();
      this.loaded = false;
      this.listedAt = viewState().listed ?? null;
    }

    async findRepos() {
      const local = (spaces() ?? []).filter((space) => !space.machine);
      const tabs = new Map(local.flatMap((space) => (space.tabs ?? []).map((tab) => [tab.id, space.id])));
      const kept = readPlaces(shared(PLACES_KEY));
      const folders = new Map(local.map((space) => [space.id, kept[space.id] ? [kept[space.id]] : []]));
      for (const pane of panes() ?? []) if (pane.cwd && tabs.has(pane.tab)) folders.get(tabs.get(pane.tab)).push(pane.cwd);
      for (const space of local) if (space.folder && folders.get(space.id).length === 0) folders.get(space.id).push(space.folder);
      const folderRepos = {};
      const spaceRepos = {};
      const roots = new Map();
      for (const space of local) {
        for (const folder of new Set(folders.get(space.id))) {
          if (!(folder in folderRepos)) {
            const out = await git(["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"], folder);
            const [root, common] = (out ?? "").trim().split("\n");
            folderRepos[folder] = root ? { root, main: common?.endsWith("/.git") ? folderOf(common) : root } : null;
          }
          const repo = folderRepos[folder];
          if (!repo) continue;
          spaceRepos[space.id] ??= repo;
          if (!roots.has(repo.root)) roots.set(repo.root, repo.main);
        }
      }
      const repos = [];
      for (const [root, main] of roots) {
        const listed = parseFileList(await git(["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.canvas"], root));
        repos.push({ root, main, label: repoLabel(root, main), files: [...listed, ...(await boardFolder(root))] });
      }
      return { repos, spaceRepos, folderRepos };
    }

    async refreshBoards() {
      try {
        const { repos, spaceRepos, folderRepos } = await this.findRepos();
        this.repos = repos;
        this.spaceRepos = spaceRepos;
        this.folderRepos = folderRepos;
        for (const file of [...this.gone]) if (await present(file)) this.gone.delete(file);
        const recent = [];
        for (const file of viewState().recent ?? []) if (await present(file)) recent.push(file);
        this.boards = withRecent(boardsOf(repos), recent);
      } finally {
        this.signed ??= this.folderSign();
        this.loaded = true;
      }
    }

    watchBoards(cx) {
      cx.timer.every(REPOS_MS, (cx) => {
        if (window()?.visible === false) return;
        cx.spawn(async (cx) => {
          await this.refreshBoards();
          cx.notify();
        });
      });
    }

    folderSign() {
      const local = (spaces() ?? []).filter((space) => !space.machine);
      const tabs = new Set(local.flatMap((space) => (space.tabs ?? []).map((tab) => tab.id)));
      const cwds = (panes() ?? []).filter((pane) => pane.cwd && tabs.has(pane.tab)).map((pane) => pane.cwd);
      const kept = readPlaces(shared(PLACES_KEY));
      return [...new Set([...local.map((space) => kept[space.id] ?? space.folder), ...cwds])].sort().join("\n");
    }

    followList(cx) {
      const listed = viewState().listed ?? null;
      const sign = this.folderSign();
      if (!this.loaded || this.refreshing || (listed === this.listedAt && sign === this.signed)) return;
      this.listedAt = listed;
      this.signed = sign;
      this.refreshing = true;
      cx.spawn(async (cx) => {
        await this.refreshBoards().finally(() => (this.refreshing = false));
        cx.notify();
      });
    }

    shownFile() {
      const want = viewState().file;
      if (want && !this.gone.has(want)) return want;
      return this.boards.find((one) => !this.gone.has(one.file))?.file ?? null;
    }

    boardEntry(file) {
      return this.boards.find((one) => one.file === file) ?? null;
    }

    repoOfFile(file) {
      const entry = this.boardEntry(file);
      if (entry?.root) return { root: entry.root, main: entry.main };
      const repo = this.repos.find((one) => file.startsWith(`${one.root}/`));
      return repo ? { root: repo.root, main: repo.main } : null;
    }
  };
