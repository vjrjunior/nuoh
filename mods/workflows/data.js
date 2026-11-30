import * as fs from "fs/promises";
import { exec, focused, knownAgents, notify, readTextFile, run, watchFolder, window } from "herdr";
import { folderOfKey, isWorkflowName, workflowList } from "../../lib/workflow.js";
import { authorPrompt, chooseAgent, cli, editPrompt, groupRuns, itemOf, RUNS_SHOWN } from "./logic.js";
import { viewState, setView } from "./state.js";

const POLL_MS = 5000;
const COMMAND_MS = 30000;
const REPOS_MS = 60 * 1000;

async function names(dir, test) {
  try {
    return (await fs.readdir(dir)).filter(test).sort();
  } catch {
    return [];
  }
}

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export const withData = (Base) =>
  class extends Base {
    command(args) {
      return exec(this.bun, [cli(this.repo), ...args], { timeout: COMMAND_MS });
    }

    fail(error, cx) {
      this.problem = String(error?.message ?? error);
      cx.notify();
    }

    async start(cx) {
      if (this.role === "body") cx.spawn(async (cx) => this.listen(cx));
      const result = await this.command(["paths"]).catch(() => null);
      try {
        this.paths = JSON.parse(result?.stdout ?? "");
      } catch {
        this.paths = null;
      }
      if (!this.paths) {
        this.problem = (result?.stderr ?? "").trim() || "the workflow command did not answer";
        cx.notify();
        return;
      }
      await this.refreshRepos();
      await this.load();
      if (this.role === "body") this.openDoc();
      cx.notify();
      if (this.role !== "switcher")
        cx.timer.every(REPOS_MS, (cx) => {
          if (window()?.visible === false) return;
          cx.spawn(async (cx) => {
            if (!(await this.refreshRepos())) return;
            await this.load();
            if (this.role === "body") this.openDoc();
            cx.notify();
          });
        });
      if (this.role === "body") {
        const agents = await knownAgents().catch(() => []);
        this.agents = [...agents].sort((a, b) => Number(Boolean(b.installed)) - Number(Boolean(a.installed)));
        cx.notify();
      }
      if (this.role === "switcher") return;
      for (const folder of [this.paths.workflows, this.paths.runs]) cx.spawn(async (cx) => this.follow(folder, cx));
    }

    async follow(folder, cx) {
      while (!this.closed) {
        const watch = watchFolder(folder);
        this.watches.push(watch);
        try {
          await watch;
        } catch {
          await cx.sleep(POLL_MS);
        }
        this.watches = this.watches.filter((one) => one !== watch);
        if (this.closed) return;
        await this.load();
        if (this.role === "body") this.openDoc();
        cx.notify();
      }
    }

    selectedName() {
      const want = viewState().workflow;
      return this.workflows.some((item) => item.name === want) ? want : (this.workflows[0]?.name ?? null);
    }

    item() {
      const name = this.selectedName();
      return this.workflows.find((one) => one.name === name) ?? null;
    }

    async load() {
      this.loading = true;
      const { sources, folders } = await this.sources();
      this.folders = folders;
      const own = sources.map((source) => ({ ...source, repo: null, repoName: null, trusted: true }));
      const repos = (this.repoSources ?? []).map((source) => ({ ...source, folder: null }));
      this.workflows = await Promise.all(
        [...own, ...repos].map(async (source) => ({
          ...itemOf(source.key, (await readTextFile(source.file).catch(() => null)) ?? ""),
          file: source.file,
          folder: source.folder,
          repo: source.repo,
          repoName: source.repoName,
          trusted: source.trusted,
        })),
      );
      const selected = this.selectedName();
      const groups = groupRuns(await names(this.paths.runs, () => true));
      const runs = {};
      for (const [name, list] of Object.entries(groups)) {
        const shown = name === selected && this.role !== "switcher" ? list.slice(0, RUNS_SHOWN) : list.slice(0, 1);
        runs[name] = (await Promise.all(shown.map((entry) => readJson(`${this.paths.runs}/${entry.id}/run.json`)))).filter(Boolean);
      }
      this.runs = runs;
      this.listener = await readJson(`${this.paths.runs}/listener.json`);
      this.loadedFor = selected;
      this.loading = false;
      if (this.role !== "body" || !selected) return;
      const newest = runs[selected]?.[0]?.id ?? null;
      const seen = this.newest[selected];
      this.newest[selected] = newest;
      if (seen !== undefined && newest !== seen && newest && viewState().run !== "newest" && viewState().run !== undefined) setView({ run: "newest" });
    }

    follows(cx) {
      if (!this.paths || this.loading || this.selectedName() === this.loadedFor) return;
      this.loading = true;
      cx.spawn(async (cx) => {
        await this.load();
        if (this.role === "body") this.openDoc();
        cx.notify();
      });
    }

    chosenRun(name) {
      const list = this.runs[name] ?? [];
      const want = viewState().run;
      if (want === null) return null;
      if (want && want !== "newest") return list.find((one) => one.id === want) ?? list[0] ?? null;
      return list[0] ?? null;
    }

    act(key, args, cx, { save = false, title = "Workflow" } = {}) {
      if (this.busy) return;
      this.busy = key;
      cx.notify();
      cx.spawn(async (cx) => {
        if (save && this.doc?.dirty) await this.save(cx);
        const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        if (result.code !== 0) notify({ title, body: (result.stderr ?? "").replace(/^workflow: /, "").trim() || `${args[0]} failed`, level: "error" });
        this.busy = null;
        await this.load();
        if (this.role === "body") this.openDoc();
        cx.notify();
      });
    }

    talk(name, task) {
      knownAgents()
        .catch(() => [])
        .then((agents) => {
          const agent = chooseAgent(agents);
          if (!agent) {
            notify({ title: "Workflows", body: "No agent is installed to write it with.", level: "warning" });
            return;
          }
          run("tab.new", { space: focused()?.space, name, folder: this.paths.workflows, argv: agent.run, task });
        });
    }

    author() {
      if (this.paths) this.talk("New workflow", authorPrompt({ bun: this.bun, repo: this.repo, workflows: this.paths.workflows }));
    }

    editWithAgent(name) {
      const item = this.workflows.find((one) => one.name === name);
      if (this.paths && name) this.talk(`Edit ${name}`, editPrompt({ bun: this.bun, repo: this.repo, workflows: this.paths.workflows, name, file: item?.repo ? item.file : null }));
    }

    async refreshRepos() {
      const result = await this.command(["sources", "--json"]).catch(() => null);
      let list = [];
      try {
        list = JSON.parse(result?.stdout ?? "[]");
      } catch {
        list = [];
      }
      const changed = JSON.stringify(list) !== JSON.stringify(this.repoSources ?? []);
      this.repoSources = Array.isArray(list) ? list : [];
      return changed;
    }

    fileArgs(item) {
      return item?.repo ? ["--file", item.file] : [];
    }

    fileOf(key) {
      return this.workflows.find((item) => item.name === key)?.file ?? `${this.paths.workflows}/${key}.json`;
    }

    async sources() {
      const dir = this.paths.workflows;
      const top = await names(dir, () => true);
      const inside = {};
      for (const entry of top.filter(isWorkflowName)) {
        try {
          inside[entry] = await fs.readdir(`${dir}/${entry}`);
        } catch {}
      }
      const { keys, folders } = workflowList(top, inside);
      return { folders, sources: keys.map((key) => ({ key, file: `${dir}/${key}.json`, folder: folderOfKey(key) })) };
    }
  };
