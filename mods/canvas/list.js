import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, openOverlay } from "herdr";
import { menuHead, menuItem, TEXT } from "../../kit/kit.js";
import { LIST, listGroups, listHeight } from "./logic.js";
import { showBoard } from "./state.js";

export const withList = (Base) =>
  class extends Base {
    openList() {
      const groups = listGroups(this.boards);
      openOverlay({ mod: "canvas", kind: "popup", width: LIST.width, height: listHeight(this.boards.length, groups.length), props: { role: "list", boards: this.boards, shown: this.shownFile(), repos: this.repos, spaceRepos: this.spaceRepos } });
    }

    initList(own) {
      this.listed = Array.isArray(own.boards) ? own.boards : [];
      this.boards = this.listed;
      this.listShown = own.shown ?? null;
      this.gone = new Set();
      this.repos = Array.isArray(own.repos) ? own.repos : [];
      this.spaceRepos = own.spaceRepos && typeof own.spaceRepos === "object" ? own.spaceRepos : {};
    }

    list(t) {
      const rows = listGroups(this.listed).flatMap((group) => [
        menuHead(group.label, { icon: group.icon }, t),
        ...group.items.map((board) =>
          menuItem(
            `canvas-pick-${board.file}`,
            {
              icon: "shapes",
              label: board.name,
              description: board.relative,
              selected: board.file === this.listShown,
              onClick: () => {
                showBoard(board.file, { recent: Boolean(board.recent) });
                closeOverlay(this.overlay);
              },
            },
            t,
          ),
        ),
      ]);
      return v_flex()
        .id("canvas-list")
        .size_full()
        .p(6)
        .gap(2)
        .child(
          v_flex()
            .id("canvas-list-rows")
            .max_h(LIST.max * LIST.row)
            .overflow_y_scrollbar()
            .gap(1)
            .when(!rows.length, (el) => el.child(div().p(8).text_size(TEXT.base).text_color(t.unknown).child("No canvases yet")))
            .children(rows),
        )
        .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
        .child(
          menuItem(
            "canvas-list-new",
            {
              icon: "plus",
              label: "New canvas",
              description: "in one of your spaces' repositories",
              onClick: () => {
                closeOverlay(this.overlay);
                this.openNew();
              },
            },
            t,
          ),
        );
    }
  };
