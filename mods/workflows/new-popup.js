import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, notify, openOverlay } from "herdr";
import { menuHead, menuItem } from "../../kit/kit.js";
import { templateIcon } from "./logic.js";
import { setView } from "./state.js";

const NEW_POPUP = { width: 380, row: 56, head: 22, rule: 9, padding: 12 };

export const withNewPopup = (Base) =>
  class extends Base {
    createBlank(cx) {
      if (!this.paths || this.busy === "new") return;
      this.busy = "new";
      cx.spawn(async (cx) => {
        const result = await this.command(["templates", "--json"]).catch(() => null);
        this.busy = null;
        let templates = [];
        try {
          templates = JSON.parse(result?.stdout ?? "[]");
        } catch {
          templates = [];
        }
        if (this.overlay) closeOverlay(this.overlay);
        const height = NEW_POPUP.padding + NEW_POPUP.row + (templates.length ? NEW_POPUP.rule + NEW_POPUP.head + templates.length * NEW_POPUP.row : 0);
        openOverlay({ mod: "workflows", kind: "popup", width: NEW_POPUP.width, height, props: { role: "new", templates, here: this.focusedFolder(), repo: this.repo, bun: this.bun } });
        cx.notify();
      });
    }

    initNew(own) {
      this.templates = Array.isArray(own.templates) ? own.templates : [];
      this.here = own.here ?? null;
      this.making = null;
    }

    make(template, cx) {
      if (this.making) return;
      this.making = template ?? "blank";
      cx.notify();
      cx.spawn(async (cx) => {
        const args = ["new", ...(template ? ["--template", template] : []), ...(this.here ? ["--here", this.here] : []), "--json"];
        const result = await this.command(args).catch((error) => ({ code: 1, stderr: String(error?.message ?? error) }));
        this.making = null;
        try {
          if (result.code !== 0) throw new Error((result.stderr ?? "").replace(/^workflow: /, "").trim() || "it wasn't written");
          setView({ workflow: JSON.parse(result.stdout).key, run: "newest" });
          closeOverlay(this.overlay);
        } catch (error) {
          notify({ title: "Workflows", body: `Could not make the workflow: ${error?.message ?? error}`, level: "error" });
        }
        cx.notify();
      });
    }

    newPopup(t) {
      return v_flex()
        .id("workflows-new-popup")
        .size_full()
        .p(6)
        .gap(2)
        .child(menuItem("workflows-new-blank", { icon: this.making === "blank" ? "loader-circle" : "plus", label: "Blank canvas", description: "a start and nothing else", onClick: (cx) => this.make(null, cx) }, t))
        .when(this.templates.length > 0, (el) =>
          el
            .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
            .child(menuHead("Templates", {}, t))
            .children(this.templates.map((one) => menuItem(`workflows-new-${one.id}`, { icon: this.making === one.id ? "loader-circle" : templateIcon(one.kind), label: one.title, description: one.about || null, detail: one.from ? "extra" : null, onClick: (cx) => this.make(one.id, cx) }, t))),
        );
    }
  };
