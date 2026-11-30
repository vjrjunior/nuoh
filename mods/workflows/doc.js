import { checking, notify, readTextFile, writeTextFile } from "herdr";
import { tidy } from "./canvas.js";
import { history, placeAll, record, redo, serialize, undo } from "./editor.js";
import { heightsOf, itemOf } from "./logic.js";

const SAVE_MS = 400;
const VERSION_MS = 2 * 60 * 1000;

export const withDoc = (Base) =>
  class extends Base {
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
      this.doc = item?.workflow ? { name, file: item.file, base: item.text, workflow: this.placed(item.workflow), history: history(), dirty: false, saving: false, conflict: null } : null;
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
      const doc = this.doc;
      if (!item?.workflow) {
        if (item && item.text !== doc.base && !doc.saving) this.saveError = `The file can't be read now: ${item.problems[0]}`;
        return;
      }
      if (doc.saving || item.text === doc.base) return;
      if (serialize(doc.workflow) === item.text) {
        doc.base = item.text;
        doc.dirty = false;
        return;
      }
      if (doc.dirty) {
        doc.conflict = item.text;
        return;
      }
      doc.history = record(doc.history, doc.workflow);
      doc.workflow = this.placed(item.workflow);
      doc.base = item.text;
      this.saveError = null;
      this.keepVersion("outside change");
      this.syncFields();
    }

    keepMine(cx) {
      const doc = this.doc;
      if (!doc?.conflict) return;
      doc.base = doc.conflict;
      doc.conflict = null;
      this.save(cx);
      cx.notify();
    }

    takeFile(cx) {
      const doc = this.doc;
      if (!doc?.conflict) return;
      const item = itemOf(doc.name, doc.conflict);
      doc.conflict = null;
      if (!item.workflow) return;
      doc.history = record(doc.history, doc.workflow);
      doc.workflow = this.placed(item.workflow);
      doc.base = item.text;
      doc.dirty = false;
      this.syncFields();
      cx.notify();
    }

    commit(next, cx, { key = null, structural = true } = {}) {
      const doc = this.doc;
      if (this.preview) return;
      if (!doc || next === doc.workflow) return;
      if (doc.workflow.locked && next.locked) return;
      doc.history = record(doc.history, doc.workflow, key);
      doc.workflow = next;
      doc.dirty = true;
      if (structural) this.syncFields();
      this.schedule(cx);
      cx.notify();
    }

    schedule(cx) {
      this.saveTask?.cancel();
      this.saveTask = cx.timer.after(SAVE_MS, (cx) => this.save(cx));
    }

    async write(doc) {
      const text = serialize(doc.workflow);
      if (text === doc.base) {
        doc.dirty = false;
        return;
      }
      doc.saving = true;
      try {
        await writeTextFile(doc.file ?? this.fileOf(doc.name), text, doc.base);
        doc.base = text;
        const item = this.workflows.find((one) => one.name === doc.name);
        if (item?.repo && item.trusted) this.command(["trust", "--file", item.file]).catch(() => null);
        if (Date.now() - (this.versionedAt[doc.name] ?? 0) >= VERSION_MS) {
          this.versionedAt[doc.name] = Date.now();
          this.keepVersion("you");
        }
        doc.dirty = serialize(doc.workflow) !== text;
      } finally {
        doc.saving = false;
      }
    }

    async save(cx) {
      const doc = this.doc;
      if (!doc?.dirty || doc.saving || doc.conflict) return;
      this.saveTask = null;
      try {
        await this.write(doc);
        this.saveError = null;
        if (doc.dirty) this.schedule(cx);
      } catch (error) {
        const now = await readTextFile(doc.file ?? this.fileOf(doc.name)).catch(() => null);
        if (now != null && now !== doc.base) doc.conflict = now;
        else this.saveError = `Could not save ${doc.name}.json: ${error?.message ?? error}`;
      }
      cx.notify();
    }

    undo(cx) {
      const doc = this.doc;
      const back = doc && undo(doc.history, doc.workflow);
      if (!back) return;
      doc.history = back.state;
      doc.workflow = back.workflow;
      this.afterHistory(cx);
    }

    redo(cx) {
      const doc = this.doc;
      const next = doc && redo(doc.history, doc.workflow);
      if (!next) return;
      doc.history = next.state;
      doc.workflow = next.workflow;
      this.afterHistory(cx);
    }

    afterHistory(cx) {
      const ids = new Set(this.doc.workflow.nodes.map((node) => node.id));
      const notes = new Set((this.doc.workflow.notes ?? []).map((note) => note.id));
      this.select(this.sel.nodes.filter((id) => ids.has(id)), this.sel.edge != null && this.doc.workflow.edges[this.sel.edge] ? this.sel.edge : null, this.sel.notes.filter((id) => notes.has(id)));
      this.doc.dirty = true;
      this.syncFields();
      this.schedule(cx);
      cx.notify();
    }
  };
