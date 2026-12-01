import { div } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { closeOverlay, exec, focused, openOverlay, writeTextFile } from "herdr";
import { button, input, menuHead, menuItem, TEXT } from "../../kit/kit.js";
import { folderOf } from "../../lib/paths.js";
import { EMPTY_BOARD, NEW_POPUP, newBoardFile, newPopupHeight, reposFirst } from "./logic.js";
import { showBoard } from "./state.js";

export const withNewPopup = (Base) =>
  class extends Base {
    openNew() {
      const shown = this.spaceRepos?.[focused()?.space]?.root ?? null;
      const repos = reposFirst(this.repos ?? [], shown).map((repo) => ({ root: repo.root, label: repo.label }));
      openOverlay({ mod: "canvas", kind: "popup", width: NEW_POPUP.width, height: newPopupHeight(repos.length), props: { role: "new", repos, taken: (this.boards ?? []).map((board) => board.file) } });
    }

    initNew(own) {
      this.newRepos = Array.isArray(own.repos) ? own.repos : [];
      this.taken = new Set(Array.isArray(own.taken) ? own.taken : []);
      this.newRepo = this.newRepos[0]?.root ?? null;
      this.newProblem = null;
      this.creating = false;
      this.nameState = InputState.new({ placeholder: "Canvas name" });
      this.nameState.on("submit", (_e, cx) => this.createBoard(cx));
    }

    createBoard(cx) {
      const name = this.nameState.value().trim();
      if (this.creating || !this.newRepo) return;
      const file = newBoardFile(this.newRepo, name, this.taken);
      this.creating = true;
      this.newProblem = null;
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          const made = await exec("mkdir", ["-p", folderOf(file)]);
          if (made.code !== 0) throw new Error(made.stderr.trim() || `mkdir exited ${made.code}`);
          await writeTextFile(file, EMPTY_BOARD, null);
          showBoard(file);
          closeOverlay(this.overlay);
        } catch (error) {
          this.creating = false;
          this.newProblem = `Could not make it: ${error?.message ?? error}`;
          cx.notify();
        }
      });
    }

    newPopup(t) {
      const rows = this.newRepos.map((repo) =>
        menuItem(`canvas-new-repo-${repo.root}`, { icon: "git-branch", label: repo.label, check: repo.root === this.newRepo, selected: repo.root === this.newRepo, onClick: (cx) => ((this.newRepo = repo.root), cx.notify()) }, t),
      );
      return v_flex()
        .id("canvas-new-popup")
        .size_full()
        .p(14)
        .gap(8)
        .child(div().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child("New canvas"))
        .child(input(this.nameState, t, { height: 30 }))
        .child(menuHead("in", { icon: "git-branch" }, t))
        .child(
          v_flex()
            .id("canvas-new-repos")
            .max_h(NEW_POPUP.rows * NEW_POPUP.row)
            .overflow_y_scrollbar()
            .gap(1)
            .when(!rows.length, (el) => el.child(div().px(8).text_size(TEXT.base).text_color(t.unknown).child("Open a space in a git repository first.")))
            .children(rows),
        )
        .child(div().flex_1())
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(div().flex_1().min_w(0).text_size(TEXT.sm).text_color(this.newProblem ? t.blocked : t.unknown).child(this.newProblem ?? ".nuoh/canvas/ in that repository"))
            .child(button("canvas-new-cancel", { label: "Cancel", variant: "ghost", size: "sm", onClick: () => closeOverlay(this.overlay) }, t))
            .child(button("canvas-new-create", { label: "Create", variant: "primary", size: "sm", disabled: !this.newRepo, loading: this.creating, onClick: (cx) => this.createBoard(cx) }, t)),
        );
    }
  };
