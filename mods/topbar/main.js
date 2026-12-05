import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, focused, hc, layout, layoutOptions, machines, openOverlay, panes, props, run, setShared, shared, spaces, theme } from "herdr";
import { avatar, iconButton, menuItem, pill, tag } from "../../kit/kit.js";
import { avatarLook } from "../../lib/space-colors.js";
import { SIDEBAR, isNarrow } from "../../lib/layout-tree.js";
import { machineGroups, parseMachines } from "../../lib/machines.js";
import { HIDE, MACHINES_POPUP, branchOf, foldSidebar, machineChoices, machineOf, machinesHeight, roleOf, savedWidth, shownSpace, sidebarTip, widthKey } from "./logic.js";

const MACHINE_ADD = { name: "machine-add" };
const TOPBAR = { name: "topbar" };
const AVATAR = 28;
const AVATAR_RADIUS = 8;
const NAME_SIZE = 17;
const CHIP_MAX = 140;

export default class Topbar extends View {
  init(given, cx) {
    this.role = roleOf({ ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) });
    this.core = null;
    if (this.role !== "machines" || checking()) return;
    cx.spawn(async (cx) => {
      try {
        this.core = parseMachines(await hc(["machine", "ls", "--json"]));
      } catch {}
      cx.notify();
    });
  }

  toggleSidebar() {
    if (layoutOptions()?.sidebar_button === HIDE) {
      run("layout.hide", { id: SIDEBAR });
      return;
    }
    const name = shared("layout");
    const next = foldSidebar(layout(), savedWidth(shared, name));
    if (next.save != null) setShared(widthKey(name), next.save);
    setShared("sidebar.collapsed", next.collapsed);
    run("layout.resize", { id: SIDEBAR, px: next.px });
  }

  sidebarButton(narrow, t) {
    return iconButton(
      "sidebar-toggle",
      { icon: "panel-left", tooltip: sidebarTip(layoutOptions()?.sidebar_button, narrow), color: t.muted, stop: true, onClick: () => this.toggleSidebar() },
      t,
    );
  }

  title(t) {
    const narrow = isNarrow(layout());
    const space = shownSpace(spaces());
    const branch = branchOf(space, focused(), panes());
    return h_flex()
      .id("title")
      .size_full()
      .min_w(0)
      .gap(10)
      .items_center()
      .when(narrow, (el) => el.justify_center())
      .when(!narrow, (el) => el.pl(12).pr(8))
      .child(this.sidebarButton(narrow, t))
      .when(!narrow && space != null, (el) =>
        el
          .child(avatar(space.name, avatarLook(space, shared("space.colors"), t), { size: AVATAR, radius: AVATAR_RADIUS }))
          .child(div().min_w(0).truncate().text_size(NAME_SIZE).font_semibold().text_color(t.foreground).child(space.name))
          .when(branch != null, (row) => row.child(tag("branch", { icon: "git-branch", label: branch, tooltip: branch, maxWidth: CHIP_MAX }, t))),
      );
  }

  machine(t) {
    const shown = shownSpace(spaces());
    const { label, icon: glyph } = machineOf(shown);
    const count = machineChoices(spaces(), machineGroups(spaces(), null, machines()), shown?.machine).length;
    return h_flex()
      .size_full()
      .min_w(0)
      .pl(4)
      .pr(2)
      .justify_end()
      .items_center()
      .child(
        pill(
          "machine",
          {
            icon: glyph,
            label,
            chevron: true,
            tooltip: "Machines",
            onClick: () => openOverlay({ mod: TOPBAR.name, kind: "popup", width: MACHINES_POPUP.width, height: machinesHeight(count), props: { role: "machines" } }),
          },
          t,
        ),
      );
  }

  machinesMenu(t) {
    const shown = shownSpace(spaces());
    const choices = machineChoices(spaces(), machineGroups(spaces(), this.core, machines()), shown?.machine);
    const close = () => closeOverlay(props()?.overlay);
    const pick = (choice) => {
      close();
      if (choice.first) run("space.select", { id: choice.first });
      else run("space.new", { machine: choice.name ?? "" });
    };
    return v_flex()
      .id("machines-menu")
      .size_full()
      .p(4)
      .gap(1)
      .bg(t.popover)
      .children(choices.map((choice) => menuItem(`machine-${choice.name ?? "local"}`, { icon: choice.icon, label: choice.label, check: choice.current, detail: choice.note?.text ?? null, onClick: () => pick(choice) }, t)))
      .child(div().mx(4).my(4).h(1).bg(t.border))
      .child(
        menuItem(
          "machine-add",
          {
            icon: "plus",
            label: "Add machine…",
            onClick: () => {
              close();
              run("mod.open", MACHINE_ADD);
            },
          },
          t,
        ),
      )
      .child(
        menuItem(
          "machine-manage",
          {
            icon: "settings",
            label: "Manage machines…",
            onClick: () => {
              close();
              run("app.settings", { section: "machines" });
            },
          },
          t,
        ),
      );
  }

  render() {
    const t = theme();
    const role = this.role ?? roleOf(props());
    if (role === "title") return this.title(t);
    if (role === "machine") return this.machine(t);
    if (role === "machines") return this.machinesMenu(t);
    return div().id("lights").size_full();
  }
}
