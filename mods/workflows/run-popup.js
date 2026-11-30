import { div } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { closeOverlay, focused, openOverlay, spaces } from "herdr";
import { button, heading, input, menuItem, TEXT, runWorktree, trustNotice } from "../../kit/kit.js";
import { inputsOf, missingInputs, RUN_POPUP, runArgs, runPopupHeight, trustLines, worktreeLine } from "./logic.js";
import { setView } from "./state.js";

const MONO = "JetBrains Mono";
const TRUST_H = 132;
const TRUST_LINE = 21;

export const withRunPopup = (Base) =>
  class extends Base {
    openRunPopup(item, { from = null, only = null, inputs: given = null } = {}) {
      if (!item?.workflow) return;
      const workflow = this.doc?.name === item.name ? this.doc.workflow : item.workflow;
      const inputs = inputsOf(workflow).map((one) => ({ ...one, value: given?.[one.name] ?? one.value }));
      const local = (spaces() ?? []).filter((space) => !space.machine);
      const worktree = worktreeLine(workflow, item.name, this.runs[item.name], Object.fromEntries(inputs.map((one) => [one.name, one.value])), { from, only });
      const trust = item.repo && !item.trusted ? { repoName: item.repoName, lines: trustLines(workflow) } : null;
      openOverlay({
        mod: "workflows",
        kind: "dialog",
        width: RUN_POPUP.width,
        height: runPopupHeight(inputs.length, local.length, worktree != null) + (trust ? TRUST_H + trust.lines.length * TRUST_LINE : 0),
        props: { role: "run", workflow: item.name, title: workflow.title ?? item.name, inputs, from, only, worktree, file: item.repo ? item.file : null, trust, repo: this.repo, bun: this.bun },
      });
    }

    initRun(own) {
      this.workflow = own.workflow ?? null;
      this.title = own.title ?? this.workflow;
      this.from = own.from ?? null;
      this.worktree = own.worktree ?? null;
      this.only = own.only ?? null;
      this.file = own.file ?? null;
      this.trust = own.trust ?? null;
      this.inputs = Array.isArray(own.inputs) ? own.inputs : [];
      this.values = Object.fromEntries(this.inputs.map((one) => [one.name, one.value ?? ""]));
      this.states = {};
      for (const one of this.inputs) {
        const state = InputState.new({ value: one.value ?? "", placeholder: one.label });
        state.on("change", (_e, cx) => {
          this.values[one.name] = state.value();
          cx.notify();
        });
        this.states[one.name] = state;
      }
      const shown = focused()?.space;
      const local = (spaces() ?? []).filter((space) => !space.machine);
      this.space = local.some((space) => space.id === shown) ? shown : (local[0]?.id ?? null);
      this.starting = false;
      this.failure = null;
    }

    startRun(cx) {
      if (this.starting || !this.space || missingInputs(this.inputs, this.values).length) return;
      this.starting = true;
      this.failure = null;
      cx.notify();
      cx.spawn(async (cx) => {
        if (this.trust) {
          const trusted = await this.command(["trust", "--file", this.file]).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
          if (trusted.code !== 0) {
            this.starting = false;
            this.failure = (trusted.stderr ?? "").replace(/^workflow: /, "").trim() || "it couldn't be trusted";
            cx.notify();
            return;
          }
        }
        const result = await this.command(runArgs(this.workflow, this.inputs, this.values, this.space, { from: this.from, only: this.only, file: this.file })).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        this.starting = false;
        if (result.code === 0) {
          setView({ workflow: this.workflow, run: "newest" });
          closeOverlay(this.overlay);
          return;
        }
        this.failure = (result.stderr ?? "").replace(/^workflow: /, "").trim() || "the run did not start";
        cx.notify();
      });
    }

    runPopup(t) {
      const local = (spaces() ?? []).filter((space) => !space.machine);
      const missing = missingInputs(this.inputs, this.values);
      const rows = Math.min(Math.max(local.length, 1), RUN_POPUP.spacesMax);
      const title = this.only ? `Run ${this.only} alone` : this.from ? `Run ${this.title} from ${this.from}` : `Run ${this.title}`;
      return v_flex()
        .id("workflows-run-popup")
        .size_full()
        .p(RUN_POPUP.padding)
        .gap(12)
        .child(
          v_flex()
            .gap(2)
            .child(div().text_size(TEXT.title).font_semibold().text_color(t.foreground).child(title))
            .child(div().text_size(TEXT.base).text_color(t.unknown).child(this.worktree?.label === "In a new worktree:" ? "Opens a new tab in a new worktree, without leaving this one." : "Opens a new tab in the space you pick, without leaving this one.")),
        )
        .child(
          v_flex()
            .id("workflows-run-body")
            .flex_1()
            .min_h(0)
            .gap(12)
            .overflow_y_scrollbar()
            .when(this.trust != null, (el) =>
              el.child(trustNotice("workflows-run-trust", { title: `Written in ${this.trust.repoName}, not by you`, note: "Its agents and commands run as you. Read them before the first run:", lines: this.trust.lines, font: MONO }, t)),
            )
            .children(
              this.inputs.map((one) =>
                v_flex()
                  .id(`workflows-input-${one.name}`)
                  .gap(4)
                  .child(div().text_size(TEXT.sm).font_semibold().text_color(t.muted).child(one.required ? `${one.label} (required)` : one.label))
                  .child(input(this.states[one.name], t, { focused: false })),
              ),
            )
            .child(
              v_flex()
                .gap(4)
                .child(heading("Space", t))
                .child(
                  v_flex()
                    .id("workflows-spaces")
                    .h(rows * RUN_POPUP.space)
                    .overflow_y_scrollbar()
                    .children(local.map((space) => menuItem(`workflows-space-${space.id}`, { icon: "folder", label: space.name, check: space.id === this.space, onClick: (cx) => this.pickSpace(space.id, cx) }, t))),
                ),
            )
            .when(this.worktree != null, (el) => el.child(runWorktree("workflows-run-worktree", { label: this.worktree.label, branch: this.worktree.branch, font: MONO }, t)))
            .when(this.failure != null, (el) => el.child(div().text_size(TEXT.base).text_color(t.blocked).child(this.failure)))
        )
        .child(
          h_flex()
            .justify_end()
            .gap(8)
            .child(button("workflows-cancel", { label: "Cancel", variant: "ghost", onClick: () => closeOverlay(this.overlay) }, t))
            .child(button("workflows-start", { label: this.trust ? "Trust and run" : "Run", icon: "play", variant: "primary", disabled: missing.length > 0 || !this.space, loading: this.starting, onClick: (cx) => this.startRun(cx) }, t)),
        );
    }

    pickSpace(id, cx) {
      this.space = id;
      cx.notify();
    }
  };
