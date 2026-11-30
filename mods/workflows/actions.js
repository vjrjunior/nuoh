import { exec, focused, home, notify, pickFolder, run, setShared, shared, spaces, terminals } from "herdr";
import { openMarkdown } from "../../lib/open-markdown.js";
import { shortFolder } from "../../lib/paths.js";
import { spaceColor } from "../../lib/space-colors.js";
import { TRIGGERS_KEY, webhookSecret } from "../../lib/workflow.js";
import { agentTerminal } from "../../lib/workflow-run.js";
import { replaceSettings } from "./editor.js";
import { sameSettings, settingsOf } from "./logic.js";

const GITHUB = { name: "github", label: "GitHub", icon: "github" };

export const withActions = (Base) =>
  class extends Base {
    openResult(path) {
      if (!path) return;
      if (/\.(md|markdown|mdx)$/i.test(path)) openMarkdown(path);
      else exec("open", [path]).catch(() => exec("xdg-open", [path]).catch(() => {}));
    }

    pickHistory(id, run, cx) {
      const name = this.lastScene?.name ?? null;
      this.history = run === (this.lastScene?.run?.id ?? null) ? null : { name, node: id, run };
      cx.notify();
    }

    backToLatest(cx) {
      this.history = null;
      cx.notify();
    }

    historySettings(id) {
      const past = this.lastScene?.history?.node === id ? this.lastScene.history.picked?.node : null;
      const node = this.doc?.workflow?.nodes?.find((one) => one.id === id);
      if (!past || !node || this.isLocked()) return null;
      return sameSettings(past, node) ? null : settingsOf(past);
    }

    useSettings(id, cx) {
      const settings = this.historySettings(id);
      if (settings) this.commit(replaceSettings(this.doc.workflow, id, settings), cx);
    }

    targets() {
      const listed = Array.isArray(this.paths?.targets) ? this.paths.targets : [];
      return listed.some((one) => one.name === GITHUB.name) ? listed : [GITHUB, ...listed];
    }

    target(name) {
      return this.targets().find((one) => one.name === name) ?? { name, label: name ?? "Pick", icon: "message-square" };
    }

    openRun() {
      this.openRunPopup(this.item());
    }

    runNow(id, cx) {
      this.menu = null;
      const item = this.item();
      if (!item) return;
      const key = `${item.name}/${id}`;
      const summary = shared(TRIGGERS_KEY);
      if (summary && typeof summary === "object" && summary[key]) {
        const next = { ...summary };
        delete next[key];
        setShared(TRIGGERS_KEY, next);
      }
      if (item.repo && !item.trusted) {
        this.openRunPopup(item);
        return;
      }
      this.act(`now:${id}`, ["run", item.name, ...this.fileArgs(item), "--trigger", id, "--event", "{}", "--json"], cx, { save: true });
    }

    missed(name, id) {
      const summary = shared(TRIGGERS_KEY);
      const entry = summary && typeof summary === "object" ? summary[`${name}/${id}`] : null;
      return entry?.missed ? entry : null;
    }

    hookUrl(name, node) {
      const port = this.paths?.port;
      return port ? `http://127.0.0.1:${port}/hook/${name}/${node.webhook?.secret ?? ""}` : null;
    }

    copy(text, cx) {
      cx.write_to_clipboard(text);
      notify({ title: "Workflows", body: "Copied the webhook's URL.", level: "success" });
    }

    newSecret(id, cx) {
      this.edit(id, "webhook", { secret: webhookSecret() }, cx);
    }

    agentNamed(program) {
      if (!program) return null;
      const agent = (this.agents ?? []).find((one) => (one.run?.[0] ?? "").split("/").pop() === program);
      return agent ? { name: agent.name, program: agent } : { name: program, program: null };
    }

    chooseFolder(id, cx) {
      cx.spawn(async (cx) => {
        const folder = await pickFolder({ prompt: "Run when a new file appears in" }).catch(() => null);
        if (folder) this.edit(id, "file.folder", this.shortFolder(folder), cx);
      });
    }

    localSpaces() {
      return (spaces() ?? []).filter((space) => !space.machine && space.folder);
    }

    shortFolder(folder) {
      return folder ? shortFolder(folder, home()) : folder;
    }

    spaceAt(folder) {
      return folder ? (this.localSpaces().find((space) => this.shortFolder(space.folder).replace(/\/+$/, "") === folder.replace(/\/+$/, "")) ?? null) : null;
    }

    spaceFill(space, t) {
      return spaceColor(space, shared("space.colors"), t);
    }

    focusedFolder() {
      const shown = this.localSpaces().find((space) => space.id === focused()?.space) ?? this.localSpaces()[0];
      return shown ? this.shortFolder(shown.folder) : "~/";
    }

    runNode(id, mode, cx) {
      this.menu = null;
      const item = this.item();
      const list = this.runs[item?.name] ?? [];
      if (!list.length) {
        this.openRunPopup(item, mode === "only" ? { only: id } : { from: id });
        cx.notify();
        return;
      }
      if (item.repo && !item.trusted) {
        this.openRunPopup(item, mode === "only" ? { only: id } : { from: id });
        cx.notify();
        return;
      }
      this.act(`${mode}:${id}`, ["run", item.name, ...this.fileArgs(item), mode === "only" ? "--only" : "--from", id, "--json"], cx, { save: true });
    }

    decide(action, id, cx) {
      const chosen = this.lastScene?.run;
      if (!chosen) return;
      this.act(`${action}:${id}`, [action, chosen.id, "--node", id], cx);
    }

    showAgent(id) {
      const scene = this.lastScene;
      const terminal = scene?.run ? agentTerminal(scene.run, scene.workflow, id) : null;
      if (terminal && (terminals() ?? []).some((one) => one.address === terminal)) run("pane.focus", { terminal });
    }

    liveAgent(id, scene) {
      const terminal = scene.run ? agentTerminal(scene.run, scene.workflow, id) : null;
      return Boolean(terminal && (terminals() ?? []).some((one) => one.address === terminal));
    }
  };
