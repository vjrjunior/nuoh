import { div } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay } from "herdr";
import { button, input, menuItem, TEXT } from "../../kit/kit.js";
import { moveTargets } from "./logic.js";
import { setView } from "./state.js";

export const withPlacePopup = (Base) =>
  class extends Base {
    openMove(item, event) {
      openOverlay({ mod: "workflows", kind: "popup", width: 240, height: 12 + (moveTargets(item.name, this.folders ?? []).length + 2) * 32, at: "pointer", props: { role: "move", key: item.name, folders: this.folders ?? [], repo: this.repo, bun: this.bun } });
    }

    openNewFolder() {
      openOverlay({ mod: "workflows", kind: "dialog", width: 340, height: 150, props: { role: "folder", folders: this.folders ?? [], repo: this.repo, bun: this.bun } });
    }

    initPlace(own) {
      this.key = own.key ?? null;
      this.folders = Array.isArray(own.folders) ? own.folders : [];
      this.asking = this.role === "folder";
      this.placeProblem = null;
      this.placing = false;
      this.placeState = InputState.new({ placeholder: "Folder name" });
      this.placeState.on("submit", (_e, cx) => this.place(cx));
    }

    place(cx, to = null) {
      if (this.placing) return;
      const folder = this.placeState.value().trim();
      const target = to ?? (this.key ? `${folder}/${this.key.split("/").pop()}` : folder);
      if (!target) return;
      this.placing = true;
      this.placeProblem = null;
      cx.notify();
      cx.spawn(async (cx) => {
        const args = this.key ? ["move", this.key, target, "--json"] : ["folder", target];
        const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        this.placing = false;
        if (result.code === 0) {
          if (this.key) setView({ workflow: target, run: "newest" });
          closeOverlay(this.overlay);
          return;
        }
        this.placeProblem = (result.stderr ?? "").replace(/^workflow: /, "").trim() || "it didn't move";
        cx.notify();
      });
    }

    placePopup(t) {
      const field = v_flex()
        .gap(6)
        .child(input(this.placeState, t, { height: 30 }))
        .when(this.placeProblem != null, (el) => el.child(div().text_size(TEXT.sm).text_color(t.blocked).child(this.placeProblem)));
      if (this.role === "folder")
        return v_flex()
          .id("workflows-folder-popup")
          .size_full()
          .p(16)
          .gap(10)
          .child(div().text_size(TEXT.title).font_semibold().text_color(t.foreground).child("New folder"))
          .child(field)
          .child(div().flex_1())
          .child(
            h_flex()
              .justify_end()
              .gap(8)
              .child(button("workflows-folder-cancel", { label: "Cancel", variant: "ghost", onClick: () => closeOverlay(this.overlay) }, t))
              .child(button("workflows-folder-make", { label: "Make it", icon: "folder-plus", variant: "primary", loading: this.placing, onClick: (cx) => this.place(cx) }, t)),
          );
      return v_flex()
        .id("workflows-move-popup")
        .size_full()
        .p(6)
        .gap(2)
        .children(moveTargets(this.key ?? "", this.folders).map((target) => menuItem(`workflows-move-${target.id}`, { icon: target.icon, label: target.label, onClick: (cx) => this.place(cx, target.id) }, t)))
        .when(!this.asking, (el) => el.child(menuItem("workflows-move-new", { icon: "folder-plus", label: "Move to a new folder…", onClick: (cx) => { this.asking = true; this.placeState.focus(); cx.notify(); } }, t)))
        .when(this.asking, (el) => el.child(div().px(4).child(field)));
    }
  };
