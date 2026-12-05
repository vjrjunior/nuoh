import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, hc, machines, openOverlay, run, setShared, settings, shared, spaces, layoutOptions } from "herdr";
import { LETTER } from "../../lib/space-colors.js";
import { connectSteps, machineGroups, parseMachines } from "../../lib/machines.js";
import { commandRow, icon, ICON_SIZE, machineHead, spaceMark, spaceRow, TEXT } from "../../kit/kit.js";

export const MACHINE_FOLDS = "spaces.machines.folded";
const POLL = 15000;
const LOCAL = "This computer";
const MACHINE_ADD = { name: "machine-add" };

const keyOf = (name) => name ?? "local";

export const withMachines = (Base) =>
  class extends Base {
    initMachines(cx) {
      this.core = null;
      this.connecting = {};
      if (checking()) return;
      this.readMachines(cx);
      cx.timer.every(POLL, (cx) => {
        if ((machines() ?? []).some((machine) => machine.name != null) || (this.core ?? []).length > 0) this.readMachines(cx);
      });
    }

    readMachines(cx) {
      cx.spawn(async (cx) => {
        let next = null;
        try {
          next = parseMachines(await hc(["machine", "ls", "--json"]));
        } catch {}
        if (next == null) return;
        this.core = next;
        cx.notify();
      });
    }

    machineGroups() {
      return machineGroups(spaces(), this.core, machines());
    }

    machineFolded(name) {
      const value = shared(MACHINE_FOLDS);
      return Array.isArray(value) && value.includes(keyOf(name));
    }

    toggleMachine(name) {
      const value = shared(MACHINE_FOLDS);
      const folds = new Set(Array.isArray(value) ? value : []);
      if (folds.has(keyOf(name))) folds.delete(keyOf(name));
      else folds.add(keyOf(name));
      setShared(MACHINE_FOLDS, [...folds]);
    }

    reconnect(group, cx) {
      const name = group.name;
      if (this.connecting[name]?.busy || !group.machine) return;
      this.connecting[name] = { busy: true, error: null };
      cx?.notify();
      cx?.spawn(async (cx) => {
        try {
          for (const step of connectSteps(group.machine)) {
            const result = await hc(step);
            if (result.code === 0) continue;
            let message = null;
            try {
              message = JSON.parse(result.stdout || result.stderr).error?.message ?? null;
            } catch {}
            throw new Error(message || result.stderr || result.stdout || "Couldn't connect.");
          }
          delete this.connecting[name];
          this.readMachines(cx);
        } catch (error) {
          this.connecting[name] = { busy: false, error: String(error?.message ?? error) };
        }
        cx.notify();
      });
    }

    machineHeadFor(group, t) {
      const state = this.connecting[group.name] ?? null;
      return machineHead(
        `machine-${keyOf(group.name)}`,
        {
          name: group.name ?? LOCAL,
          local: group.name == null,
          note: group.note,
          open: !this.machineFolded(group.name),
          connect: group.rebuilt
            ? {
                label: state?.busy ? "Connecting…" : "Connect",
                error: state?.error ?? null,
                tooltip: state?.error ?? "This machine was rebuilt or replaced. Connect to the new one.",
                onClick: (cx) => this.reconnect(group, cx),
              }
            : null,
          warn: group.warns ? { tooltip: "Agents stop when you disconnect. Click for the fix.", onClick: () => openOverlay({ mod: MACHINE_ADD.name, kind: "dialog", width: 560 }) } : null,
          onAdd: group.ready ? () => run("space.new", { machine: group.name ?? "" }) : null,
          onClick: () => this.toggleMachine(group.name),
        },
        t,
      );
    }

    remoteRows(group, t) {
      const kind = layoutOptions()?.space_marks;
      const rows = group.spaces.map((space) =>
        spaceRow(`remote-${space.id}`, { avatar: { name: space.name, fill: this.fill(space, t), letter: LETTER, kind }, name: space.name, branch: space.branch ?? "", status: space.status, selected: Boolean(space.active) }, t)
          .on_click(() => run("space.select", { id: space.id }))
          .on_mouse_down("right", () => this.menu(space, { key: space.id, kind: "space", row: { name: space.name } })),
      );
      const login = group.login ? [commandRow(`login-${group.name}`, { text: group.login, font: settings()?.font ?? null, onCopy: (cx) => cx.write_to_clipboard(group.login) }, t)] : [];
      const empty =
        rows.length > 0
          ? []
          : group.layout === "loading"
            ? [div().id(`loading-${group.name}`).h(30).flex_none().px(10).flex().items_center().text_size(TEXT.base).text_color(t.dim).child("Loading…")]
            : group.ready
              ? [
                  h_flex()
                    .id(`there-${group.name}`)
                    .h(30)
                    .flex_none()
                    .px(10)
                    .gap(8)
                    .items_center()
                    .rounded(6)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hover))
                    .on_click(() => run("space.new", { machine: group.name }))
                    .child(icon("plus", { size: ICON_SIZE.sm, color: t.unknown }))
                    .child(div().text_size(TEXT.base).text_color(t.unknown).child("New space there")),
                ]
              : [];
      return [...login, ...rows, ...empty];
    }

    machineSection(group, t, local) {
      const open = !this.machineFolded(group.name);
      return [this.machineHeadFor(group, t), ...(open ? (group.name == null ? local : this.remoteRows(group, t)) : [])];
    }

    compactMachine(group, t) {
      const loud = group.login || group.rebuilt || group.warns;
      return h_flex()
        .id(`compact-machine-${keyOf(group.name)}`)
        .h(22)
        .flex_none()
        .mt(4)
        .justify_center()
        .items_center()
        .tooltip(group.login ? `${group.name} needs a login: ${group.login}` : group.name ? `${group.name}${group.note ? ` · ${group.note.text}` : ""}` : LOCAL)
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.toggleMachine(group.name))
        .child(
          h_flex()
            .size(18)
            .rounded(5)
            .items_center()
            .justify_center()
            .bg(t.foreground + "0D")
            .child(icon(group.name == null ? "monitor" : "server", { size: 11, color: loud ? t.blocked : t.muted })),
        );
    }

    compactRemote(group, t) {
      const kind = layoutOptions()?.space_marks;
      return group.spaces.map((space) =>
        h_flex()
          .id(`compact-remote-${space.id}`)
          .h(26)
          .flex_none()
          .justify_center()
          .items_center()
          .when(Boolean(space.active), (el) => el.bg(t.raised))
          .hover((s) => s.bg(t.hover))
          .tooltip(space.name)
          .on_click(() => run("space.select", { id: space.id }))
          .on_mouse_down("right", () => this.menu(space, { key: space.id, kind: "space", row: { name: space.name } }))
          .child(spaceMark(space.name, { fill: this.fill(space, t), letter: LETTER }, { kind, size: 18, radius: 5, textSize: 10 })),
      );
    }
  };
