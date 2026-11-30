import { div } from "gpui-kit";
import { InputState, h_flex } from "gpui-base";
import { notify, readTextFile, run, terminals, writeTextFile } from "herdr";
import { button, iconButton, input, pill, runPill, viewTile } from "../../kit/kit.js";
import { FINAL, runStatus } from "../../lib/workflow-run.js";
import { serialize } from "./editor.js";
import { liveRuns, pillOf, runActions } from "./logic.js";
import { viewState, setView } from "./state.js";

export const withBar = (Base) =>
  class extends Base {
    band(t) {
      const item = this.item();
      const name = item?.name ?? null;
      const chosen = name ? this.chosenRun(name) : null;
      const live = liveRuns(terminals());
      const status = runStatus(chosen, live.has(chosen?.id), Date.now());
      const pillState = pillOf(chosen, status);
      const actions = runActions(status);
      const action = actions[0];
      const actionLook = {
        stop: { label: "Stop", icon: "circle-x" },
        resume: { label: "Resume", icon: "play" },
        retry: { label: "Retry", icon: "rotate-cw" },
      }[action];
      const removable = chosen?.worktree && !chosen.worktree.removed && FINAL.includes(chosen.status);
      const pillActions = [
        actionLook ? { ...actionLook, loading: this.busy === action, onClick: (cx) => this.act(action, [action, chosen.id], cx) } : null,
        removable ? { key: "cleanup", label: "Remove worktree", icon: "git-branch", variant: "danger", loading: this.busy === "cleanup", onClick: (cx) => this.act("cleanup", ["cleanup", chosen.id], cx, { title: "The worktree stays" }) } : null,
      ];
      const drawer = Boolean(viewState().drawer);
      return h_flex()
        .id("workflows-bar")
        .size_full()
        .min_w(0)
        .pl(12)
        .pr(2)
        .gap(10)
        .items_center()
        .child(viewTile("route", t))
        .child(pill("workflows-switch", { icon: "list", label: `All workflows · ${this.workflows.length}`, chevron: true, tooltip: "Workflows", onClick: () => this.openSwitcher() }, t))
        .when(item != null, (el) => el.child(this.titleField(item, t)))
        .when(pillState != null, (el) =>
          el
            .child(
              runPill(
                "workflows-pill",
                {
                  status: pillState.status,
                  number: chosen.number,
                  at: pillState.at,
                  onAt: pillState.step ? () => setView({ focus: pillState.step, focusAt: Date.now() }) : null,
                  actions: pillActions,
                },
                t,
              ),
            )
            .when(live.has(chosen.id) && chosen.runner != null, (row) => row.child(iconButton("workflows-runner", { icon: "terminal", tooltip: "The run's tab", stop: true, onClick: () => run("pane.focus", { terminal: chosen.runner }) }, t)))
            .child(iconButton("workflows-hide-run", { icon: "x", tooltip: "Hide this run", stop: true, onClick: () => setView({ run: null }) }, t)),
        )
        .child(div().flex_1())
        .when(item != null, (el) =>
          el
            .child(button("workflows-agent-edit", { label: item.workflow ? "Edit with an agent" : "Fix with an agent", icon: "bot", variant: "ghost", size: "sm", stop: true, onClick: () => this.editWithAgent(item.name) }, t))
            .child(button("workflows-runs", { label: "Runs", icon: "activity", variant: drawer ? "tinted" : "ghost", size: "sm", stop: true, onClick: () => setView({ drawer: !drawer }) }, t))
            .child(button("workflows-run", { label: "Run workflow", icon: "play", variant: "primary", size: "sm", disabled: !item.workflow || item.problems.length > 0, stop: true, onClick: () => this.openRunPopup(item) }, t)),
        )
        .when(item == null && this.paths != null, (el) => el.child(pill("workflows-new", { icon: "plus", label: "New workflow", tooltip: "Blank, or from a template", onClick: (cx) => this.createBlank(cx) }, t)));
    }

    titleField(item, t) {
      const title = item.workflow?.title ?? item.name;
      if (this.titleState && this.titleFor === item.name) return div().w(260).flex_none().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(input(this.titleState, t, { height: 28 }));
      return div()
        .id("workflows-title")
        .min_w(0)
        .max_w(320)
        .truncate()
        .text_size(17)
        .font_semibold()
        .text_color(t.foreground)
        .when(item.workflow != null, (el) => el.hover((s) => s.text_color(t.accent)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.startTitle(item, cx)))
        .child(title);
    }

    startTitle(item, cx) {
      this.titleFor = item.name;
      this.titleState?.release();
      this.titleState = InputState.new({ value: item.workflow?.title ?? item.name, placeholder: "Workflow name" });
      const done = (cx) => this.finishTitle(cx);
      this.titleState.on("submit", (_e, cx) => done(cx));
      this.titleState.on("blur", (_e, cx) => done(cx));
      this.titleState.focus();
      cx.notify();
    }

    finishTitle(cx) {
      const state = this.titleState;
      const name = this.titleFor;
      if (!state) return;
      const title = state.value().trim();
      this.titleState = null;
      this.titleFor = null;
      state.release();
      cx.notify();
      if (!title || !this.paths) return;
      cx.spawn(async (cx) => {
        const path = this.fileOf(name);
        try {
          const text = await readTextFile(path);
          const value = JSON.parse(text);
          if (value.title === title) return;
          await writeTextFile(path, serialize({ ...value, title }), text);
        } catch (error) {
          notify({ title: "Workflows", body: `Could not rename it: ${error?.message ?? error}`, level: "error" });
        }
        cx.notify();
      });
    }
  };
