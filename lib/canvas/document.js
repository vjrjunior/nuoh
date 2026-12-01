import { readTextFile, writeTextFile } from "herdr";
import { history, record, redo, undo } from "./history.js";

export const SAVE_MS = 400;

export function newDoc({ name, file = null, base, model }) {
  return { name, file, base, model, history: history(), dirty: false, saving: false, conflict: null };
}

export const withDocument = (Base) =>
  class extends Base {
    takeText(text, model, problem = null) {
      const doc = this.doc;
      if (!model) {
        if (text != null && text !== doc.base && !doc.saving) this.saveError = `The file can't be read now: ${problem}`;
        return;
      }
      if (doc.saving || text === doc.base) return;
      if (this.textOf(doc.model) === text) {
        doc.base = text;
        doc.dirty = false;
        return;
      }
      if (doc.dirty) {
        doc.conflict = text;
        return;
      }
      doc.history = record(doc.history, doc.model);
      doc.model = this.placed(model);
      doc.base = text;
      this.saveError = null;
      this.outsideTaken?.();
      this.afterChange?.();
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
      const text = doc.conflict;
      const model = this.modelOf(text);
      doc.conflict = null;
      if (!model) return;
      doc.history = record(doc.history, doc.model);
      doc.model = this.placed(model);
      doc.base = text;
      doc.dirty = false;
      this.afterChange?.();
      cx.notify();
    }

    commit(next, cx, { key = null, structural = true } = {}) {
      const doc = this.doc;
      if (!doc || next === doc.model || this.refuses?.(next, doc)) return;
      doc.history = record(doc.history, doc.model, key);
      doc.model = next;
      doc.dirty = true;
      if (structural) this.afterChange?.();
      this.schedule(cx);
      cx.notify();
    }

    schedule(cx) {
      this.saveTask?.cancel();
      this.saveTask = cx.timer.after(SAVE_MS, (cx) => this.save(cx));
    }

    async write(doc) {
      const text = this.textOf(doc.model);
      if (text === doc.base) {
        doc.dirty = false;
        return;
      }
      doc.saving = true;
      try {
        await writeTextFile(this.pathOf(doc), text, doc.base);
        doc.base = text;
        this.wrote?.(doc);
        doc.dirty = this.textOf(doc.model) !== text;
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
        const now = await readTextFile(this.pathOf(doc)).catch(() => null);
        if (now != null && now !== doc.base) doc.conflict = now;
        else this.saveError = `Could not save ${this.fileLabel(doc)}: ${error?.message ?? error}`;
      }
      cx.notify();
    }

    undo(cx) {
      const doc = this.doc;
      const back = doc && undo(doc.history, doc.model);
      if (!back) return;
      doc.history = back.state;
      doc.model = back.model;
      this.afterHistory(cx);
    }

    redo(cx) {
      const doc = this.doc;
      const next = doc && redo(doc.history, doc.model);
      if (!next) return;
      doc.history = next.state;
      doc.model = next.model;
      this.afterHistory(cx);
    }

    afterHistory(cx) {
      this.pruneSelection?.();
      this.doc.dirty = true;
      this.afterChange?.();
      this.schedule(cx);
      cx.notify();
    }
  };
