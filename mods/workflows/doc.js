import { checking, notify, readTextFile } from "herdr";
import { newDoc, withDocument } from "../../lib/canvas/document.js";
import { tidy } from "./canvas.js";
import { placeAll, serialize } from "./editor.js";
import { heightsOf, itemOf } from "./logic.js";

const VERSION_MS = 2 * 60 * 1000;

function workflowDoc(doc) {
  return Object.defineProperty(doc, "workflow", {
    get() {
      return this.model;
    },
    set(value) {
      this.model = value;
    },
  });
}

export const withDoc = (Base) =>
  class extends withDocument(Base) {
    openDoc() {
      const item = this.item();
      const name = item?.name ?? null;
      if (this.doc && this.doc.name === name) return this.reconcile(item);
      if (this.doc?.dirty) this.write(this.doc).catch(() => {});
      this.releaseFields();
      this.select();
      this.menu = null;
      this.renaming = null;
      this.pull = null;
      this.drag = null;
      this.saveError = null;
      this.memo = null;
      if (this.doc) this.cameras[this.doc.name] = this.camera;
      this.camera = name ? (this.cameras[name] ?? null) : null;
      this.doc = item?.workflow ? workflowDoc(newDoc({ name, file: item.file, base: item.text, model: this.placed(item.workflow) })) : null;
      this.preview = null;
      this.versions = null;
      if (this.doc) {
        this.versionedAt[name] = Date.now();
        this.keepVersion("opened");
      }
      this.syncFields();
    }

    versionArgs(why) {
      const doc = this.doc;
      return doc ? ["version", doc.name, "--why", why, ...(doc.file ? ["--file", doc.file] : [])] : null;
    }

    keepVersion(why) {
      const args = this.versionArgs(why);
      if (!args || checking() || !this.bun) return Promise.resolve();
      return this.command(args).catch(() => null);
    }

    async loadVersions(cx) {
      if (!this.doc) return;
      const result = await this.command(["versions", this.doc.name, "--json"]).catch(() => null);
      try {
        this.versions = JSON.parse(result?.stdout ?? "[]");
      } catch {
        this.versions = [];
      }
      cx.notify();
    }

    pickDrawerTab(tab, cx) {
      this.drawerTab = tab;
      if (tab === "versions") cx.spawn(async (cx) => this.loadVersions(cx));
      else this.preview = null;
      cx.notify();
    }

    showVersion(version, cx) {
      cx.spawn(async (cx) => {
        const text = await readTextFile(version.file).catch(() => null);
        let body = null;
        try {
          body = JSON.parse(text ?? "").text;
        } catch {
          body = null;
        }
        const item = body ? itemOf(this.doc?.name ?? "", body) : null;
        if (!item?.workflow) {
          notify({ title: "Workflows", body: "That version can't be drawn.", level: "error" });
          return;
        }
        this.preview = { at: version.at, why: version.why, workflow: this.placed(item.workflow) };
        this.select();
        this.menu = null;
        cx.notify();
      });
    }

    backFromVersion(cx) {
      this.preview = null;
      cx.notify();
    }

    restoreVersion(cx) {
      const preview = this.preview;
      if (!preview || !this.doc || this.busy) return;
      this.busy = "restore";
      cx.notify();
      cx.spawn(async (cx) => {
        if (this.doc.dirty) await this.save(cx);
        await this.keepVersion("before restore");
        this.busy = null;
        this.preview = null;
        this.commit(JSON.parse(JSON.stringify(preview.workflow)), cx);
        await this.save(cx);
        await this.loadVersions(cx);
      });
    }

    placed(workflow) {
      const copy = JSON.parse(JSON.stringify(workflow));
      if (copy.nodes.every((node) => Array.isArray(node.at))) return copy;
      const places = tidy(copy, heightsOf(copy, {}));
      const missing = Object.fromEntries(copy.nodes.filter((node) => !Array.isArray(node.at)).map((node) => [node.id, places[node.id]]));
      return placeAll(copy, missing);
    }

    reconcile(item) {
      this.takeText(item?.text ?? null, item?.workflow ?? null, item?.problems[0]);
    }

    textOf(workflow) {
      return serialize(workflow);
    }

    modelOf(text) {
      return itemOf(this.doc.name, text).workflow;
    }

    pathOf(doc) {
      return doc.file ?? this.fileOf(doc.name);
    }

    fileLabel(doc) {
      return `${doc.name}.json`;
    }

    refuses(next, doc) {
      return Boolean(this.preview) || Boolean(doc.workflow.locked && next.locked);
    }

    afterChange() {
      this.syncFields();
    }

    outsideTaken() {
      this.keepVersion("outside change");
    }

    wrote(doc) {
      const item = this.workflows.find((one) => one.name === doc.name);
      if (item?.repo && item.trusted) this.command(["trust", "--file", item.file]).catch(() => null);
      if (Date.now() - (this.versionedAt[doc.name] ?? 0) >= VERSION_MS) {
        this.versionedAt[doc.name] = Date.now();
        this.keepVersion("you");
      }
    }

    pruneSelection() {
      const ids = new Set(this.doc.workflow.nodes.map((node) => node.id));
      const notes = new Set((this.doc.workflow.notes ?? []).map((note) => note.id));
      this.select(this.sel.nodes.filter((id) => ids.has(id)), this.sel.edge != null && this.doc.workflow.edges[this.sel.edge] ? this.sel.edge : null, this.sel.notes.filter((id) => notes.has(id)));
    }
  };
