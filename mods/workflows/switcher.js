import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, openOverlay, terminals } from "herdr";
import { menuHead, menuItem, TEXT, toneColor } from "../../kit/kit.js";
import { runStatus } from "../../lib/workflow-run.js";
import { liveRuns, RUN_LOOK, SWITCHER, switcherGroups, switcherHeight } from "./logic.js";
import { setView } from "./state.js";

export const withSwitcher = (Base) =>
  class extends Base {
    openSwitcher() {
      const heads = switcherGroups(this.workflows, this.folders ?? []).filter((group) => group.label).length;
      openOverlay({ mod: "workflows", kind: "popup", width: SWITCHER.width, height: switcherHeight(this.workflows.length, heads), props: { role: "switcher", repo: this.repo, bun: this.bun } });
    }

    switcher(t) {
      const selected = this.selectedName();
      const live = liveRuns(terminals());
      const now = Date.now();
      const row = (item) => {
        const status = runStatus(this.runs[item.name]?.[0] ?? null, live.has(this.runs[item.name]?.[0]?.id), now);
        const steps = item.workflow?.nodes.length ?? 0;
        return div()
          .id(`workflows-row-${item.name}`)
          .when(!item.repo, (el) =>
            el.on_mouse_down("right", (event, cx) => {
              cx.stop_propagation();
              this.openMove(item, event);
            }),
          )
          .child(
            menuItem(
              `workflows-pick-${item.name}`,
              {
                icon: item.workflow && !item.problems.length ? "route" : "exclamation",
                dot: status ? toneColor(RUN_LOOK[status].tone, t) : undefined,
                label: item.workflow?.title ?? item.name,
                description: item.workflow ? [`${steps} ${steps === 1 ? "step" : "steps"}`, status ? RUN_LOOK[status].label : null, item.repo ? "from the repository" : null].filter(Boolean).join(" · ") : item.problems[0],
                selected: item.name === selected,
                danger: !item.workflow,
                onClick: () => {
                  setView({ workflow: item.name, run: "newest" });
                  closeOverlay(this.overlay);
                },
              },
              t,
            ),
          );
      };
      const rows = switcherGroups(this.workflows, this.folders ?? []).flatMap((group) => [
        group.label ? menuHead(group.label, { icon: group.icon }, t) : null,
        ...group.items.map(row),
        group.label && !group.items.length ? div().px(30).pb(4).text_size(TEXT.md).text_color(t.dim).child("empty") : null,
      ]).filter(Boolean);
      return v_flex()
        .id("workflows-switcher")
        .size_full()
        .p(6)
        .gap(2)
        .child(v_flex().id("workflows-switcher-rows").max_h(SWITCHER.max * SWITCHER.row).overflow_y_scrollbar().gap(1).children(rows))
        .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
        .child(menuItem("workflows-switcher-blank", { icon: "plus", label: "New workflow", description: "blank, or from a template", onClick: (cx) => this.createBlank(cx) }, t))
        .child(
          menuItem(
            "workflows-switcher-folder",
            {
              icon: "folder-plus",
              label: "New folder",
              onClick: () => {
                closeOverlay(this.overlay);
                this.openNewFolder();
              },
            },
            t,
          ),
        )
        .child(
          menuItem(
            "workflows-switcher-agent",
            {
              icon: "bot",
              label: "Write one with an agent",
              onClick: () => {
                this.author();
                closeOverlay(this.overlay);
              },
            },
            t,
          ),
        );
    }
  };
