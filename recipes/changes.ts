import { type Copy, exact, findNode, kitImport, type LayoutNode, type Recipe, span } from "./recipe";

export const CHANGES = { name: "changes", from: "mods" } as const;

const HERDR_IMPORT = 'theme, settings, window, props } from "herdr";';
const BOX = ".when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))";
const HEADER_START = ".child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(8).items_center()";
const HEADER_END = ".child(div().text_size(11).text_color(t.ansi1).child(`−${del}`)))";
const BRANCH = "panes().find((p) => p.pane === focused()?.pane)?.branch";
const CLOSE = 'iconButton("changes-close", { icon: "x", tooltip: "Close", stop: true, onClick: () => run("layout.hide", { id: "panel" }) }, t)';
const HEADER = `.child(paneHeader("changes-head", { icon: "git-compare", title: "Changes", chip: chip(\`\${this.files.length} files\`, {}, t), place: panePlace(this.root, ${BRANCH}, home()), actions: [${CLOSE}] }, t).bg(t.surface).rounded_t(BODY_RADIUS))
      .when(this.files.length > 0, el => el.child(h_flex().h(30).flex_none().px(14).gap(8).items_center().child(heading("Uncommitted", t)).child(div().flex_1()).child(div().text_size(11).text_color(t.ansi2).child(\`+\${add}\`)).child(div().text_size(11).text_color(t.ansi1).child(\`−\${del}\`))))`;

export const changes: Recipe = {
  name: "changes",
  mods: [CHANGES],
  apply({ copies, layout }) {
    const copy = copies.changes as Copy;
    kitImport(copy, ["BODY_RADIUS", "chip", "heading", "iconButton", "paneHeader", "panePlace"]);
    exact(copy, HERDR_IMPORT, 'theme, settings, window, props, home, run } from "herdr";');
    exact(copy, BOX, ".rounded(BODY_RADIUS).bg(t.background)");
    span(copy, HEADER_START, HEADER_END, HEADER);
    (findNode(layout, "changes").content as LayoutNode).mod = CHANGES.name;
  },
};
