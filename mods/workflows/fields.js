import { InputState, TextareaState } from "gpui-base";
import { checking } from "herdr";
import { DEFAULT_BRANCH, graphOf } from "../../lib/workflow.js";
import { fieldsOf, fieldValue, sameValue, setField, setWorktree } from "./editor.js";
import { CHIP_FIELDS, chipProblem, refQuery, shownRefs, tokensOf, untokened } from "./logic.js";

const AREAS = { task: 3, notify: 2, text: 2 };
const PLACEHOLDERS = {
  show: "What to show (optional)",
  model: "default",
  title: "Title (the workflow's when empty)",
  notify: "What to show",
  write: "~/notes/file.md",
  on: "42, #42 or its URL",
  text: "What to send",
  "schedule.at": "09:00, 14:00",
  "schedule.every": "30m or 2h",
  "event.title": "Title contains…",
  "event.folder": "In any folder",
  "file.folder": "~/Downloads",
  "file.match": "Any name, or *.pdf",
  worktree: DEFAULT_BRANCH,
};

export const withFields = (Base) =>
  class extends Base {
    field(id, field) {
      return this.fields.get(`${id}:${field}`) ?? null;
    }

    wanted() {
      const keys = new Map();
      for (const node of this.doc?.workflow.nodes ?? []) for (const field of fieldsOf(node, this.doc.workflow)) keys.set(`${node.id}:${field}`, { node, field });
      return keys;
    }

    syncFields() {
      if (checking()) return;
      const wanted = this.wanted();
      for (const [key, state] of this.fields) {
        if (wanted.has(key)) continue;
        state.release();
        this.fields.delete(key);
        if (this.typing === key) this.typing = null;
      }
      for (const [key, { node, field }] of wanted) {
        const existing = this.fields.get(key);
        if (existing) {
          if (!sameValue(field, existing.value(), node, this.doc.workflow)) this.fill(existing, field, fieldValue(node, field, this.doc.workflow));
          continue;
        }
        const input = field.startsWith("input.") ? this.doc?.workflow.inputs?.[field.slice(6)] : null;
        const options = { value: fieldValue(node, field, this.doc.workflow), placeholder: input ? (input.label ?? field.slice(6)) : (PLACEHOLDERS[field] ?? "") };
        const state = AREAS[field] ? TextareaState.new({ ...options, rows: AREAS[field] }) : InputState.new(options);
        const id = node.id;
        if (CHIP_FIELDS.includes(field)) {
          this.fill(state, field, options.value);
          state.on("submit", (_e, cx) => this.submitRef(id, field, cx));
        }
        state.on("change", (_e, cx) => {
          if (CHIP_FIELDS.includes(field)) this.chipsChanged(id, field, state, cx);
          this.typed(id, field, state.value(), cx);
        });
        state.on("focus", (_e, cx) => {
          this.typing = key;
          if (this.sel.node !== id) this.select([id]);
          cx.notify();
        });
        state.on("blur", (_e, cx) => {
          if (this.typing === key) this.typing = null;
          cx.notify();
        });
        this.fields.set(key, state);
      }
    }

    fill(state, field, value) {
      const tokens = CHIP_FIELDS.includes(field) ? tokensOf(value) : [];
      state.set_value(tokens.length ? { text: value ?? "", tokens } : (value ?? ""));
    }

    refMenuFor(id, field) {
      return this.menu?.kind === "ref" && this.menu.node === id && this.menu.field === field ? this.menu : null;
    }

    chipsChanged(id, field, state, cx) {
      if (typeof state.content !== "function") return;
      const cursor = state.selected_range?.().start ?? state.value().length;
      const loose = untokened(state.content());
      for (const span of [...loose].reverse()) state.replace_range_with_token(span.range, span.token);
      if (loose.length) state.set_selected_range({ start: cursor, end: cursor });
      const text = state.value();
      const open = this.refMenuFor(id, field);
      if (open && AREAS[field] && text.length === open.text.length + 1 && text[cursor - 1] === "\n" && text.slice(0, cursor - 1) + text.slice(cursor) === open.text) {
        state.set_selected_range({ start: cursor - 1, end: cursor });
        state.replace("");
        this.pickRef(this.refChoice(), cx);
        return;
      }
      const query = refQuery(text, cursor);
      if (query) this.menu = { kind: "ref", node: id, field, start: query.start, query: query.query, text, index: open && open.query === query.query ? open.index : 0 };
      else if (open) this.menu = null;
    }

    refChoice() {
      const menu = this.menu;
      if (menu?.kind !== "ref" || !this.doc) return null;
      const refs = shownRefs(this.doc.workflow, menu.node, menu.query);
      return refs[Math.min(menu.index, refs.length - 1)]?.ref ?? null;
    }

    submitRef(id, field, cx) {
      if (this.refMenuFor(id, field)) this.pickRef(this.refChoice(), cx);
    }

    moveRef(delta, cx) {
      const menu = this.menu;
      const count = shownRefs(this.doc.workflow, menu.node, menu.query).length;
      if (!count) return;
      this.menu = { ...menu, index: (menu.index + delta + count) % count };
      cx.notify();
    }

    pickRef(ref, cx) {
      const menu = this.menu;
      if (menu?.kind !== "ref") return;
      this.menu = null;
      const state = this.field(menu.node, menu.field);
      if (ref && state) {
        state.replace_range_with_token({ start: menu.start, end: menu.start + 2 + menu.query.length }, { id: `ref-${menu.start}`, text: `{{${ref}}}`, label: ref });
        state.focus();
        this.typed(menu.node, menu.field, state.value(), cx);
      }
      cx.notify();
    }

    chipProblem(id, ref) {
      const workflow = this.lastScene?.workflow ?? this.doc?.workflow;
      if (!workflow) return null;
      const graph = this.memo?.workflow === workflow ? this.memo.graph : graphOf(workflow);
      return chipProblem(workflow, graph, id, ref);
    }

    releaseFields() {
      for (const state of this.fields.values()) state.release();
      this.fields.clear();
      this.typing = null;
    }

    typed(id, field, value, cx) {
      const node = this.doc?.workflow.nodes.find((one) => one.id === id);
      if (!node || sameValue(field, value, node, this.doc.workflow)) return;
      if (field === "worktree") {
        this.commit(setWorktree(this.doc.workflow, value), cx, { key: `${id}:${field}`, structural: false });
        return;
      }
      this.commit(setField(this.doc.workflow, id, field, value), cx, { key: `${id}:${field}`, structural: false });
    }
  };
