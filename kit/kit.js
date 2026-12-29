import { div, image, svg } from "gpui-kit";
import { h_flex, Input, Textarea, v_flex } from "gpui-base";

export const KIT = { name: "kit" };
export const CONTROL = { tiny: 18, small: 22, regular: 24, row: 28, large: 32 };
export const TEXT = { xs: 10.5, sm: 11, md: 11.5, base: 12, lg: 12.5, xl: 13, title: 13.5 };
export const RADIUS = { pill: 4, control: 5, round: 9, panel: 10 };
export const ICON_SIZE = { sm: 11, md: 12, lg: 14 };
export const CARD_HEADER = 40;
export const MENU_ITEM = 30;
const STATUS_LABEL = { blocked: "Needs you", working: "Working", done: "Done" };
const STATUS_FILL = { blocked: "1F", working: "1F", done: "1A" };
export const ICONS = [
  "activity",
  "align-horizontal-justify-center",
  "align-horizontal-justify-end",
  "align-horizontal-justify-start",
  "align-horizontal-space-between",
  "align-vertical-justify-center",
  "align-vertical-justify-end",
  "align-vertical-justify-start",
  "align-vertical-space-between",
  "arrow-down",
  "arrow-left",
  "arrow-right",
  "arrow-up",
  "arrow-up-right",
  "bell",
  "bot",
  "brain",
  "building-2",
  "calendar",
  "calendar-clock",
  "center-dot",
  "check",
  "check-heavy",
  "chevron-down",
  "chevron-right",
  "chevrons-down-up",
  "circle",
  "circle-alert",
  "circle-check",
  "circle-x",
  "clickup",
  "clock",
  "columns-2",
  "command",
  "copy",
  "copy-plus",
  "cursor",
  "diamond",
  "diamond-fill",
  "exclamation",
  "external-link",
  "eye",
  "file",
  "file-pen",
  "file-plus",
  "file-text",
  "flag",
  "folder",
  "folder-open",
  "folder-plus",
  "frame",
  "gauge",
  "git-branch",
  "git-compare",
  "git-fork",
  "git-graph",
  "git-pull-request",
  "github",
  "grip-vertical",
  "group",
  "hand",
  "history",
  "image",
  "layers",
  "link",
  "list",
  "list-checks",
  "list-filter",
  "loader-circle",
  "lock",
  "lock-open",
  "map",
  "maximize",
  "maximize-2",
  "message-square",
  "minimize-2",
  "minus",
  "monitor",
  "mouse-pointer-2",
  "network",
  "panel-left",
  "pen-line",
  "pin",
  "pin-off",
  "play",
  "plus",
  "radio",
  "refresh-cw",
  "repeat",
  "rotate-cw",
  "route",
  "rows-2",
  "search",
  "server",
  "settings",
  "shapes",
  "square",
  "square-kanban",
  "sticky-note",
  "terminal",
  "trash-2",
  "triangle-alert",
  "type",
  "ungroup",
  "webhook",
  "x",
  "zap",
  "zed",
];

export const iconPath = (name) => `mods/${KIT.name}/icons/${name}.svg`;

export function icon(name, { size = ICON_SIZE.md, color } = {}) {
  return svg(iconPath(name))
    .size(size)
    .flex_none()
    .when(color != null, (el) => el.text_color(color));
}

export function programIcon(program, { size = ICON_SIZE.lg, color, fallback = null } = {}, t) {
  if (!program?.icon) return fallback ? icon(fallback, { size, color: color ?? t.muted }) : null;
  if (program.tint) return svg(program.icon).size(size).flex_none().text_color(color ?? program.tile ?? t.foreground);
  return image(program.icon).w(size).h(size).flex_none();
}

export function statusDot(color, { size = 7, hollow = false } = {}) {
  return div()
    .size(size)
    .flex_none()
    .rounded(RADIUS.round)
    .when(!hollow, (el) => el.bg(color))
    .when(hollow, (el) => el.border(1.5).border_color(color));
}

export function mark(kind, color, { size = ICON_SIZE.sm } = {}) {
  if (kind === "dot") return statusDot(color, { size: 7 });
  if (kind === "ring") return statusDot(color, { size: 7, hollow: true });
  return icon(kind, { size, color });
}

export const toneColor = (tone, t) => ({ blocked: t.blocked, working: t.working, done: t.done, accent: t.accent }[tone] ?? t.unknown);

const STEP_NODE = 18;

export function stepNode(state, t) {
  const box = h_flex().size(STEP_NODE).flex_none().items_center().justify_center().rounded(RADIUS.round);
  if (state === "done") return box.bg(t.done).child(icon("check-heavy", { size: 11, color: t.accent_foreground }));
  if (state === "current") {
    return div()
      .relative()
      .size(STEP_NODE)
      .flex_none()
      .child(div().absolute().left(0).top(0).size(STEP_NODE).rounded(RADIUS.round).border(1.5).border_color(t.accent))
      .child(icon("center-dot", { size: STEP_NODE, color: t.accent }).absolute().left(0).top(0));
  }
  if (state === "bad") return box.border(1.5).border_color(t.blocked).child(icon("exclamation", { size: 11, color: t.blocked }));
  return box.border(1.5).border_color(t.input);
}

const BUTTON_SIZE = {
  sm: { height: 22, px: 8, gap: 5, radius: 6, text: TEXT.md, icon: 10 },
  md: { height: 28, px: 10, gap: 6, radius: 8, text: TEXT.base, icon: 12 },
  lg: { height: 34, px: 12, gap: 7, radius: 10, text: TEXT.lg, icon: 13 },
};

function buttonLook(variant, t) {
  if (variant === "primary") return { bg: t.solid ?? t.accent, text: t.solid_foreground ?? t.accent_foreground, icon: t.solid_foreground ?? t.accent_foreground, strong: true };
  if (variant === "tinted") return { bg: t.accent + "1F", hover: t.accent + "33", text: t.accent, icon: t.accent };
  if (variant === "danger") return { bg: t.blocked + "1F", hover: t.blocked + "33", text: t.blocked, icon: t.blocked };
  if (variant === "ghost") return { hover: t.foreground + "0D", text: t.muted, icon: t.unknown };
  return { bg: t.foreground + "0D", hover: t.foreground + "17", border: t.foreground + "14", hoverBorder: t.foreground + "24", text: t.foreground, icon: t.muted };
}

export function button(id, { label, icon: iconName, variant = "secondary", size = "md", iconColor, full = false, maxWidth, disabled = false, loading = false, tooltip, stop = false, onClick }, t) {
  const dims = BUTTON_SIZE[size] ?? BUTTON_SIZE.md;
  const look = buttonLook(variant, t);
  const glyph = loading ? icon("loader-circle", { size: dims.icon, color: iconColor ?? look.icon }).spin(900) : iconName != null ? icon(iconName, { size: dims.icon, color: iconColor ?? look.icon }) : null;
  return h_flex()
    .id(id)
    .flex_none()
    .h(dims.height)
    .px(dims.px)
    .gap(dims.gap)
    .items_center()
    .rounded(dims.radius)
    .text_size(dims.text)
    .text_color(look.text)
    .when(look.strong, (el) => el.font_semibold())
    .when(!look.strong, (el) => el.font_medium())
    .when(look.bg != null, (el) => el.bg(look.bg))
    .when(look.border != null, (el) => el.border_1().border_color(look.border))
    .when(disabled, (el) => el.opacity(0.4))
    .when(!disabled && look.strong, (el) => el.hover((s) => s.opacity(0.9)))
    .when(!disabled && !look.strong, (el) => el.hover((s) => (look.hoverBorder ? s.bg(look.hover).border_color(look.hoverBorder) : s.bg(look.hover))))
    .when(full, (el) => el.w_full().justify_center())
    .when(maxWidth != null, (el) => el.min_w(0).max_w(maxWidth))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(stop, (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
    .on_click((_e, cx) => {
      if (stop) cx.stop_propagation();
      onClick?.(cx);
    })
    .when(glyph != null, (el) => el.child(glyph))
    .when(label != null && maxWidth == null, (el) => el.child(label))
    .when(label != null && maxWidth != null, (el) => el.child(div().min_w(0).truncate().child(label)));
}

export const CONFIRM_MS = 4000;
const CONFIRM_TONE = { danger: "danger", accent: "tinted" };

export function confirmButton(id, { label, armedLabel, icon: iconName, armedIcon, tone = "danger", variant = "secondary", size = "sm", armed = null, timeout = CONFIRM_MS, tooltip, armedTooltip = "Click again to confirm", disabled = false, loading = false, full = false, maxWidth, onArm, onConfirm, onDisarm }, t) {
  const idle = disabled || loading;
  const on = armed != null && !idle;
  const look = on ? { label: armedLabel ?? label, icon: armedIcon ?? iconName, variant: CONFIRM_TONE[tone] ?? CONFIRM_TONE.danger, tooltip: armedTooltip } : { label, icon: iconName, variant, tooltip };
  const press = (cx) => {
    if (idle) return;
    if (on) return onConfirm?.(cx, armed);
    const token = {};
    onArm?.(cx, token);
    cx.timer.after(timeout, (cx) => onDisarm?.(cx, token));
  };
  return button(id, { ...look, size, disabled, loading, full, maxWidth, stop: true, onClick: press }, t).when(on, (el) => el.on_mouse_down_out((_e, cx) => onDisarm?.(cx, armed)));
}

const ICON_BUTTON_SIZE ={ xs: { size: CONTROL.tiny, icon: ICON_SIZE.md, radius: RADIUS.control }, sm: { size: CONTROL.small, icon: ICON_SIZE.md, radius: 6 }, md: { size: CONTROL.row, icon: ICON_SIZE.lg, radius: 7 } };

export function iconButton(id, { icon: iconName, tooltip, variant = "ghost", size = "md", color, selected = false, stop = false, onPress, onClick }, t) {
  const bordered = variant === "bordered";
  const dims = bordered ? { size: 34, icon: ICON_SIZE.lg, radius: 10 } : (ICON_BUTTON_SIZE[size] ?? ICON_BUTTON_SIZE.md);
  return div()
    .id(id)
    .size(dims.size)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(dims.radius)
    .text_color(color ?? t.muted)
    .when(bordered, (el) => el.bg(t.surface).border_1().border_color(t.foreground + "12").hover((s) => s.bg(t.raised).border_color(t.foreground + "24").text_color(t.foreground)))
    .when(!bordered && selected, (el) => el.bg(t.foreground + "14"))
    .when(!bordered, (el) => el.hover((s) => s.bg(t.foreground + (selected ? "14" : "0D")).text_color(color ?? t.foreground)))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(stop || onPress != null, (el) =>
      el.on_mouse_down("left", (_e, cx) => {
        onPress?.(cx);
        if (stop) cx.stop_propagation();
      }),
    )
    .on_click((_e, cx) => {
      if (stop) cx.stop_propagation();
      onClick?.(cx);
    })
    .child(icon(iconName, { size: dims.icon }));
}

const SEGMENT_SIZE = {
  md: { height: CONTROL.row, px: 10, iconPx: 7, radius: 8, text: TEXT.lg, icon: ICON_SIZE.lg, pad: 3, groupRadius: 11 },
  sm: { height: CONTROL.small, px: 8, iconPx: 5, radius: 6, text: TEXT.base, icon: ICON_SIZE.md, pad: 2, groupRadius: 8 },
};

export function segment(id, { icon: iconName, label, selected = false, tooltip, size = "md", onClick }, t) {
  const dims = SEGMENT_SIZE[size] ?? SEGMENT_SIZE.md;
  return h_flex()
    .id(id)
    .flex_none()
    .h(dims.height)
    .px(label != null ? dims.px : dims.iconPx)
    .gap(6)
    .items_center()
    .rounded(dims.radius)
    .text_size(dims.text)
    .text_color(selected ? t.foreground : t.muted)
    .when(selected, (el) => el.bg(t.foreground + "14").font_medium())
    .when(!selected, (el) => el.hover((s) => s.bg(t.foreground + "0A").text_color(t.foreground)))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => onClick?.(cx))
    .when(iconName != null, (el) => el.child(icon(iconName, { size: dims.icon })))
    .when(label != null, (el) => el.child(label));
}

export function input(state, t, { kind = "text", focused = true, height = CONTROL.large, font } = {}) {
  const start = kind === "start";
  const glyph = kind === "search" ? icon("search", { size: 13, color: t.unknown }) : start ? icon("plus", { size: ICON_SIZE.md, color: t.muted }) : null;
  return h_flex()
    .h(height)
    .w_full()
    .px(10)
    .gap(8)
    .items_center()
    .rounded(9)
    .bg(t.background)
    .border_1()
    .when(start, (el) => el.border_dashed())
    .border_color(focused ? t.accent + "B3" : t.foreground + (start ? "24" : "14"))
    .text_size(TEXT.lg)
    .text_color(t.foreground)
    .when(font != null, (el) => el.font_family(font))
    .when(glyph != null, (el) => el.child(glyph))
    .child(div().flex_1().min_w(0).child(Input.new(state)));
}

export function link(id, { label, icon: iconName, onClick }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .gap(4)
    .items_center()
    .text_size(TEXT.md)
    .font_medium()
    .text_color(t.muted)
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => onClick?.(cx))
    .child(label)
    .when(iconName != null, (el) => el.child(icon(iconName, { size: ICON_SIZE.md, color: t.unknown })));
}

const LEADING_EMOJI = /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*)/u;

export function markOf(name) {
  const text = name ?? "";
  const emoji = LEADING_EMOJI.exec(text)?.[0] ?? null;
  if (emoji == null) return { emoji: null, letter: [...text][0]?.toUpperCase() ?? "?", name: text };
  const rest = text.slice(emoji.length).trim();
  return { emoji, letter: emoji, name: rest || text };
}

export function avatar(name, { fill, letter }, { size = 22, radius = 6, textSize = 12 } = {}) {
  const mark = markOf(name);
  return h_flex()
    .size(size)
    .flex_none()
    .rounded(radius)
    .bg(fill)
    .items_center()
    .justify_center()
    .text_size(mark.emoji ? textSize + 2 : textSize)
    .font_bold()
    .text_color(letter)
    .child(mark.letter);
}

export function swatch(id, { fill, selected = false, onClick }, t) {
  return h_flex()
    .id(id)
    .size(16)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(8)
    .when(selected, (el) => el.border(1).border_color(t.foreground))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick?.(cx))
    .child(div().size(10).rounded(5).bg(fill));
}

export const SPACE_MARKS = { color: "color", letter: "letter" };

export function spaceMark(name, look, { kind = SPACE_MARKS.letter, size = 22, radius = 6, textSize = 12 } = {}) {
  if (kind !== SPACE_MARKS.color) return avatar(name, look, { size, radius, textSize });
  const mark = markOf(name);
  return h_flex()
    .size(size)
    .flex_none()
    .items_center()
    .justify_center()
    .when(mark.emoji != null, (el) => el.text_size(textSize + 2).child(mark.emoji))
    .when(mark.emoji == null, (el) => el.child(div().size(9).rounded(3).bg(look.fill)));
}

const CHIP_FILL = { blocked: "1F", working: "1F", done: "1A", accent: "1F" };

export function chip(text, { tone = "neutral", size = "sm", dot = false, icon: iconName, iconColor } = {}, t) {
  const color = CHIP_FILL[tone] != null ? t[tone] : t.muted;
  const fill = CHIP_FILL[tone] != null ? color + CHIP_FILL[tone] : t.foreground + "0F";
  const md = size === "md";
  const xs = size === "xs";
  return h_flex()
    .flex_none()
    .h(md ? CONTROL.regular : xs ? 16 : CONTROL.tiny)
    .px(md ? 8 : xs ? 5 : 6)
    .gap(md && iconName != null ? 5 : 6)
    .items_center()
    .rounded(md ? 7 : xs ? RADIUS.pill : RADIUS.control)
    .bg(fill)
    .text_size(md ? TEXT.base : xs ? TEXT.xs : TEXT.sm)
    .when(!xs, (el) => el.font_medium())
    .text_color(color)
    .when(iconName != null, (el) => el.child(icon(iconName, { size: ICON_SIZE.sm, color: iconColor ?? color })))
    .when(iconName == null && (dot || md), (el) => el.child(statusDot(color, { size: 6 })))
    .child(text);
}

export function statusChip(status, t, { label } = {}) {
  const text = label ?? STATUS_LABEL[status];
  if (text == null || STATUS_FILL[status] == null) return null;
  return chip(text, { tone: status }, t);
}

export function zoomChip(id, { count, onClick }, t) {
  return chip(`Zoomed · ${count} panes`, { icon: "minimize-2", iconColor: t.accent }, t)
    .id(id)
    .tooltip("Show all panes")
    .hover((s) => s.bg(t.foreground + "1A"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick?.(cx);
    });
}

export function chipButton(id, { text, tone = "neutral", size = "md", open = false, tooltip, disabled = false, onClick }, t) {
  const color = CHIP_FILL[tone] != null ? t[tone] : t.muted;
  const lit = CHIP_FILL[tone] != null ? color + "33" : t.foreground + "1A";
  return chip(text, { tone, size }, t)
    .id(id)
    .when(open, (el) => el.bg(lit))
    .child(icon("chevron-down", { size: ICON_SIZE.sm, color }))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled, (el) =>
      el
        .hover((s) => s.bg(lit))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick?.(cx);
        }),
    );
}

export function tag(id, { icon: iconName, label, chevron = false, bordered = false, tooltip, maxWidth, onClick }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(CONTROL.small)
    .min_w(0)
    .when(maxWidth != null, (el) => el.max_w(maxWidth))
    .px(7)
    .gap(5)
    .items_center()
    .rounded(6)
    .bg(t.foreground + "0D")
    .when(bordered, (el) => el.border_1().border_color(t.foreground + "14"))
    .text_size(TEXT.base)
    .text_color(t.muted)
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(onClick != null, (el) => el.hover((s) => s.bg(t.foreground + "14")).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => onClick(cx)))
    .when(iconName != null, (el) => el.child(icon(iconName, { size: ICON_SIZE.md, color: t.unknown })))
    .child(div().min_w(0).truncate().child(label))
    .when(chevron, (el) => el.child(icon("chevron-down", { size: ICON_SIZE.sm, color: t.dim })));
}

export function paneTile(content, t) {
  return h_flex().size(24).flex_none().items_center().justify_center().rounded(7).bg(t.foreground + "0D").child(content);
}

export const PANE_HEADER = 42;
export const BODY_RADIUS = 13;

export function panePlace(folder, branch, homeDir) {
  const short = !folder ? "" : homeDir && (folder === homeDir || folder.startsWith(`${homeDir}/`)) ? `~${folder.slice(homeDir.length)}` : folder;
  return [short, branch].filter(Boolean).join(" · ");
}

export function paneHeader(id, { tile, icon: iconName, title, muted = false, chip: badge = null, place = "", actions = [] }, t) {
  return h_flex()
    .id(id)
    .h(PANE_HEADER)
    .flex_none()
    .min_w(0)
    .pl(10)
    .pr(6)
    .gap(8)
    .items_center()
    .child(tile ?? paneTile(icon(iconName, { size: ICON_SIZE.lg, color: t.muted }), t))
    .child(div().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(muted ? t.muted : t.foreground).child(title))
    .when(badge != null, (el) => el.child(badge))
    .child(div().flex_1().min_w(0).truncate().text_right().text_size(TEXT.base).text_color(t.dim).when(Boolean(place), (el) => el.child(place)))
    .when(actions.length > 0, (el) => el.child(h_flex().flex_none().gap(2).items_center().children(actions)));
}

export function paneFilter(id, children, t) {
  return h_flex().id(id).flex_none().min_w(0).pl(10).pr(6).pb(8).gap(8).items_center().text_color(t.foreground).children(children);
}

export function paneBody(t) {
  return v_flex().flex_1().min_h(0).min_w(0).bg(t.background).rounded_b(BODY_RADIUS);
}

export function menuItem(id, { icon: iconName, image: picture, program, dot, label, description, detail, selected = false, check = false, danger = false, disabled = false, onClick }, t) {
  const color = disabled ? t.dim : danger ? t.blocked : t.foreground;
  const iconColor = disabled ? t.dim : danger ? t.blocked : t.muted;
  return h_flex()
    .id(id)
    .min_h(MENU_ITEM)
    .flex_none()
    .px(8)
    .gap(8)
    .when(description != null, (el) => el.py(6).items_start())
    .when(description == null, (el) => el.items_center())
    .rounded(7)
    .text_size(TEXT.xl)
    .text_color(color)
    .when(selected && !disabled, (el) => el.bg(t.foreground + "0D"))
    .when(!disabled, (el) => el.hover((s) => s.bg(t.foreground + "0D")).on_click((_e, cx) => onClick?.(cx)))
    .when(dot != null || iconName != null || picture != null || program?.icon != null, (el) =>
      el.child(
        h_flex()
          .w(ICON_SIZE.lg)
          .h(18)
          .flex_none()
          .items_center()
          .justify_center()
          .when(dot != null, (box) => box.child(statusDot(dot, { size: 9 })))
          .when(dot == null && picture != null, (box) => box.child(image(picture).size(ICON_SIZE.lg).flex_none()))
          .when(dot == null && picture == null && program?.icon != null, (box) => box.child(programIcon(program, { size: ICON_SIZE.lg }, t)))
          .when(dot == null && picture == null && program?.icon == null && iconName != null, (box) => box.child(icon(iconName, { size: ICON_SIZE.lg, color: iconColor }))),
      ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(div().min_w(0).truncate().child(label))
        .when(description != null, (el) => el.child(div().text_size(TEXT.md).text_color(t.unknown).child(description))),
    )
    .when(detail != null, (el) => el.child(div().flex_none().text_size(TEXT.md).text_color(t.dim).child(detail)))
    .when(check, (el) => el.child(h_flex().h(18).items_center().child(icon("check", { size: 13, color: t.accent }))));
}

export function cardHeader(id, { icon: iconName, label, count }, t) {
  return h_flex()
    .id(id)
    .h(CARD_HEADER)
    .flex_none()
    .pl(14)
    .pr(8)
    .gap(8)
    .items_center()
    .child(icon(iconName, { size: ICON_SIZE.lg, color: t.muted }))
    .child(div().flex_none().text_size(TEXT.xl).font_medium().text_color(t.muted).child(label))
    .when(count != null, (el) => el.child(div().flex_none().text_size(TEXT.base).text_color(t.dim).child(String(count))))
    .child(div().flex_1());
}

export function viewTile(iconName, t) {
  return h_flex()
    .size(28)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(8)
    .bg(t.foreground + "14")
    .border_1()
    .border_color(t.foreground + "1F")
    .child(icon(iconName, { size: 16, color: t.foreground }));
}

export function pill(id, { icon: iconName, label, chevron = false, spin = false, color, tooltip, onClick }, t) {
  const glyph = icon(iconName, { size: label == null || chevron ? ICON_SIZE.lg : 13, color: color ?? t.muted });
  return h_flex()
    .id(id)
    .flex_none()
    .min_w(0)
    .h(34)
    .when(label == null, (el) => el.w(34).justify_center())
    .when(label != null, (el) => el.px(10).gap(6))
    .items_center()
    .rounded(10)
    .bg(t.surface)
    .border_1()
    .border_color(t.foreground + "12")
    .text_size(TEXT.lg)
    .text_color(t.muted)
    .hover((s) => s.bg(t.raised).border_color(t.foreground + "24").text_color(t.foreground))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => onClick?.(cx))
    .child(spin ? glyph.spin(900) : glyph)
    .when(label != null, (el) => el.child(div().min_w(0).truncate().child(label)))
    .when(chevron, (el) => el.child(icon("chevron-down", { size: ICON_SIZE.md, color: t.dim })));
}

export function viewCard(id, t, { lit = false, dim = false } = {}) {
  return v_flex()
    .id(id)
    .min_w(0)
    .bg(t.surface)
    .rounded(14)
    .border_1()
    .border_color(lit ? t.accent : t.foreground + "12")
    .shadow_md()
    .when(dim, (el) => el.opacity(0.45));
}


export function heading(text, t, right) {
  return h_flex()
    .justify_between()
    .text_size(TEXT.xs)
    .font_medium()
    .text_color(t.unknown)
    .child(div().child(text.toUpperCase()))
    .when(right != null, (el) => el.child(div().text_color(t.dim).child(String(right))));
}

export function divider(t) {
  return div().h(1).flex_none().bg(t.foreground + "0A");
}

export function popover(el, t) {
  return el.rounded(10).bg(t.raised).border_1().border_color(t.foreground + "1F").shadow_lg();
}

export function stepCard(t) {
  return v_flex().p(8).gap(4).rounded(RADIUS.panel).bg(t.surface).border_1().border_color(t.foreground + "0F");
}

export function detailLine(name, { detail, color, mark: kind }, t) {
  return v_flex()
    .child(divider(t))
    .child(
      h_flex()
        .h(26)
        .gap(10)
        .items_center()
        .text_size(TEXT.md)
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(name))
        .child(
          h_flex()
            .flex_none()
            .gap(4)
            .items_center()
            .text_size(TEXT.sm)
            .text_color(color)
            .when(kind != null, (el) => el.child(mark(kind, color, { size: ICON_SIZE.md })))
            .child(detail),
        ),
    );
}

export function timelineStep(id, { name, node = "todo", current = false, note, last = false, chevron = null, onToggle, body }, t) {
  const done = node === "done";
  const noteColor = node === "bad" ? t.blocked : current ? t.accent : done ? t.done : t.unknown;
  const head = h_flex()
    .id(id)
    .h(20)
    .gap(8)
    .items_center()
    .child(
      div()
        .flex_none()
        .text_size(TEXT.xl)
        .text_color(current ? t.foreground : done ? t.muted : t.unknown)
        .when(current, (el) => el.font_semibold())
        .child(name),
    )
    .when(chevron != null, (el) => el.child(icon(chevron === "down" ? "chevron-down" : "chevron-right", { size: ICON_SIZE.md, color: t.unknown })))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .justify_end()
        .child(
          div()
            .min_w(0)
            .truncate()
            .text_size(TEXT.base)
            .text_color(noteColor)
            .when(done && !current, (el) => el.opacity(0.75))
            .child(note ?? ""),
        ),
    )
    .when(onToggle != null, (el) => el.on_click((_e, cx) => onToggle(cx)));
  const rail = h_flex()
    .flex_1()
    .justify_center()
    .items_stretch()
    .when(!last, (el) => el.child(div().w(1.5).bg(done ? t.done : t.foreground + "1A").when(done, (line) => line.opacity(0.35))));
  return h_flex()
    .items_stretch()
    .gap(10)
    .child(v_flex().flex_none().w(18).child(h_flex().h(20).items_center().justify_center().child(stepNode(node, t))).child(rail))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .pb(body != null ? 14 : 12)
        .child(head)
        .when(body != null, (el) => el.child(div().pt(8).child(body))),
    );
}

const CHECK_TONE = { passed: "done", failed: "blocked", asking: "working", sent: "working" };

export function checkRow(id, { code, codeFont, steps, expected, state = "pending", label, saw, actions = [], open = null, note = null }, t) {
  const asking = state === "asking";
  const indent = (el) => el.pl(36);
  return v_flex()
    .id(id)
    .gap(4)
    .p(8)
    .rounded(8)
    .when(asking, (el) => el.bg(t.selection ?? t.raised).border_1().border_color(t.accent + "80"))
    .child(
      h_flex()
        .items_start()
        .gap(8)
        .child(
          div()
            .flex_none()
            .w(28)
            .when(codeFont != null, (el) => el.font_family(codeFont))
            .text_size(TEXT.md)
            .text_color(t.unknown)
            .child(code),
        )
        .child(div().flex_1().min_w(0).text_size(TEXT.base).text_color(t.foreground).child(steps))
        .child(chip(label ?? state, { tone: CHECK_TONE[state] ?? "neutral" }, t)),
    )
    .child(indent(div()).text_size(TEXT.md).text_color(t.muted).child(`→ ${expected}`))
    .when(Boolean(saw), (el) => el.child(indent(div()).text_size(TEXT.md).text_color(t.blocked).child(saw)))
    .when(actions.length > 0 || open != null, (el) =>
      el.child(
        indent(h_flex())
          .pt(4)
          .gap(6)
          .items_center()
          .children(actions)
          .child(div().flex_1())
          .when(open != null, (row) => row.child(open)),
      ),
    )
    .when(note != null, (el) => el.child(indent(v_flex()).pt(4).gap(4).child(note)));
}

export function profile(id, { label, off = false, onClick }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(CONTROL.regular)
    .px(8)
    .gap(6)
    .items_center()
    .rounded(7)
    .bg(t.foreground + "08")
    .border_1()
    .border_color(t.foreground + "14")
    .text_size(TEXT.base)
    .font_medium()
    .text_color(off ? t.muted : t.foreground)
    .hover((s) => s.bg(t.foreground + "14"))
    .on_click((_e, cx) => onClick?.(cx))
    .child(statusDot(off ? t.dim : t.accent, { size: 6 }))
    .child(off ? "Off" : label)
    .child(icon("chevron-down", { size: ICON_SIZE.sm, color: t.unknown }));
}

export function laneRow(id, { color, code, codeFont, title, badge = null, step, why, dots = [], action = null, last = false, onClick }, t) {
  const dot = (state) => {
    if (state === "done") return statusDot(t.done, { size: 6 }).opacity(0.6);
    if (state === "current") return statusDot(color, { size: 6 });
    return statusDot(t.dim, { size: 6, hollow: true });
  };
  return v_flex()
    .child(
      h_flex()
        .py(10)
        .gap(10)
        .items_center()
        .child(div().flex_none().w(3).h(34).rounded(2).bg(color))
        .child(
          v_flex()
            .id(id)
            .flex_1()
            .min_w(0)
            .gap(5)
            .hover((s) => s.opacity(0.85))
            .on_click((_e, cx) => onClick?.(cx))
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  div()
                    .flex_none()
                    .when(codeFont != null, (el) => el.font_family(codeFont))
                    .text_size(TEXT.md)
                    .text_color(t.unknown)
                    .child(code),
                )
                .child(div().flex_1().min_w(0).truncate().text_size(TEXT.lg).font_medium().text_color(t.foreground).child(title))
                .when(badge != null, (el) => el.child(badge)),
            )
            .child(
              h_flex()
                .gap(8)
                .items_center()
                .text_size(TEXT.md)
                .child(h_flex().flex_none().gap(3).items_center().children(dots.map(dot)))
                .child(div().flex_none().font_medium().text_color(color).child(step))
                .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(why ?? "")),
            ),
        )
        .when(action != null, (el) => el.child(action)),
    )
    .when(!last, (el) => el.child(divider(t)));
}

export function nextStep(id, { label, icon: iconName, disabled = false, loading = false, target, aside = null, note, onClick }, t) {
  return v_flex()
    .gap(6)
    .child(button(id, { label, icon: iconName, variant: "primary", size: "lg", full: true, disabled, loading, onClick }, t))
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(TEXT.md)
        .child(div().flex_1().min_w(0).truncate().text_color(t.unknown).child(`→ ${target ?? ""}`))
        .when(aside != null, (el) => el.child(aside)),
    )
    .when(Boolean(note), (el) => el.child(div().text_size(TEXT.sm).text_color(t.working).child(note)));
}

export function releaseCard({ heading: head, title, items = null, shots = [], warning = null, copy = null }, t) {
  const rows = [];
  for (let index = 0; index < shots.length; index += 2) rows.push(shots.slice(index, index + 2));
  return v_flex()
    .gap(10)
    .child(div().text_size(TEXT.xs).font_medium().text_color(t.unknown).child(String(head ?? "").toUpperCase()))
    .child(div().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(title))
    .when(items != null, (el) =>
      el.child(
        h_flex()
          .items_stretch()
          .gap(8)
          .child(div().flex_none().w(2).rounded(1).bg(t.accent))
          .child(div().flex_1().min_w(0).text_size(TEXT.md).text_color(t.muted).child(items)),
      ),
    )
    .children(
      rows.map((pair) =>
        h_flex()
          .gap(6)
          .items_start()
          .children(
            pair.map((shot) =>
              v_flex()
                .id(shot.id)
                .flex_1()
                .min_w(0)
                .gap(4)
                .when(shot.onClick != null, (el) => el.on_click((_e, cx) => shot.onClick(cx)))
                .child(image(shot.image).w_full().h(84).rounded(6))
                .child(div().min_w(0).truncate().text_size(TEXT.xs).text_color(t.unknown).child(shot.caption ?? "")),
            ),
          ),
      ),
    )
    .when(warning != null, (el) =>
      el.child(
        v_flex()
          .gap(4)
          .p(8)
          .rounded(8)
          .bg(t.working + "0D")
          .border_1()
          .border_color(t.working + "66")
          .text_size(TEXT.md)
          .child(div().text_color(t.working).child(warning.text))
          .when(warning.action != null, (box) => box.child(warning.action)),
      ),
    )
    .when(copy != null, (el) => el.child(copy));
}

export function emptyState({ icon: iconName = "command", title, detail, action = null }, t) {
  return v_flex()
    .w_full()
    .pt(40)
    .pb(24)
    .gap(10)
    .items_center()
    .child(
      h_flex()
        .size(32)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(9)
        .bg(t.foreground + "0A")
        .border_1()
        .border_color(t.foreground + "0F")
        .child(icon(iconName, { size: ICON_SIZE.lg, color: t.muted })),
    )
    .child(
      v_flex()
        .w_full()
        .gap(4)
        .items_center()
        .child(div().text_center().text_size(TEXT.xl).font_medium().text_color(t.foreground).child(title))
        .when(Boolean(detail), (el) => el.child(div().text_center().text_size(TEXT.base).text_color(t.unknown).child(detail))),
    )
    .when(action != null, (el) => el.child(div().pt(4).child(action)));
}

export function lastClick(text, { ok = true } = {}, t) {
  const color = ok ? t.done : t.working;
  return h_flex()
    .flex_none()
    .py(10)
    .gap(6)
    .items_center()
    .border_t_1()
    .border_color(t.foreground + "0A")
    .child(icon(ok ? "check" : "exclamation", { size: ICON_SIZE.md, color }))
    .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(color).child(text));
}

export function segmentGroup(id, segments, t, { size = "md" } = {}) {
  const dims = SEGMENT_SIZE[size] ?? SEGMENT_SIZE.md;
  return h_flex().id(id).flex_none().p(dims.pad).gap(2).items_center().rounded(dims.groupRadius).bg(t.surface).border_1().border_color(t.foreground + "12").children(segments);
}

export function cardLink(id, { label, onClick }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(26)
    .px(8)
    .gap(5)
    .items_center()
    .rounded(7)
    .bg(t.foreground + "08")
    .hover((s) => s.bg(t.foreground + "14"))
    .on_click((_e, cx) => onClick?.(cx))
    .child(div().text_size(TEXT.base).text_color(t.muted).child(label))
    .child(icon("arrow-up-right", { size: ICON_SIZE.md, color: t.unknown }));
}

export function statCard(id, { icon: iconName, label, value, legend = [], onClick }, t) {
  const number = typeof value === "number";
  return viewCard(id, t)
    .hover((s) => s.bg(t.raised))
    .on_click((_e, cx) => onClick?.(cx))
    .child(
      h_flex()
        .h(CARD_HEADER)
        .flex_none()
        .pl(14)
        .pr(10)
        .gap(8)
        .items_center()
        .child(icon(iconName, { size: ICON_SIZE.lg, color: t.muted }))
        .child(div().flex_1().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(t.muted).child(label))
        .child(icon("arrow-up-right", { size: 13, color: t.dim })),
    )
    .child(
      v_flex()
        .px(14)
        .gap(6)
        .child(div().h(36).text_size(number ? 30 : 15).font_semibold().text_color(number ? t.foreground : t.muted).child(String(value)))
        .child(
          h_flex()
            .gap(12)
            .min_w(0)
            .overflow_hidden()
            .children(legend.map((part) => h_flex().flex_none().gap(6).items_center().child(statusDot(part.color, { size: 6 })).child(div().text_size(TEXT.base).text_color(t.unknown).child(part.text)))),
        ),
    );
}

const rowBox = (id, height, t) => h_flex().id(id).h(height).px(8).gap(12).items_center().rounded(10);
export const ROW_COLUMN = 150;
export const ROW_ACTION = 210;

export function needRow(id, { avatar: face, title, chip: badge, note, time, action }, t) {
  return rowBox(id, 58, t)
    .hover((s) => s.bg(t.foreground + "0A"))
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(3)
        .child(h_flex().gap(8).items_center().min_w(0).child(div().min_w(0).truncate().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(title)).when(badge != null, (el) => el.child(badge)))
        .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.unknown).child(note ?? "")),
    )
    .when(time != null, (el) => el.child(div().flex_none().text_size(TEXT.base).text_color(t.dim).child(time)))
    .when(action != null, (el) => el.child(action));
}

export function flightRow(id, { avatar: face, title, code, codeFont, branch, step, color, count, segments = [], action, why }, t) {
  const gap = 3;
  const width = Math.min(22, Math.floor((ROW_COLUMN - gap * (segments.length - 1)) / Math.max(1, segments.length)));
  return rowBox(id, 56, t)
    .hover((s) => s.bg(t.foreground + "0A"))
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(3)
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .min_w(0)
            .child(div().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(t.foreground).child(title))
            .when(Boolean(code), (el) => el.child(div().flex_none().when(codeFont != null, (c) => c.font_family(codeFont)).text_size(TEXT.md).text_color(t.dim).child(code))),
        )
        .child(h_flex().gap(5).items_center().min_w(0).child(icon("git-branch", { size: ICON_SIZE.sm, color: t.unknown })).child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.unknown).child(branch ?? ""))),
    )
    .child(
      v_flex()
        .w(ROW_COLUMN)
        .flex_none()
        .gap(7)
        .child(h_flex().gap(6).items_center().min_w(0).child(div().min_w(0).truncate().text_size(TEXT.base).font_medium().text_color(color).child(step)).child(div().flex_none().text_size(TEXT.base).text_color(t.dim).child(count ?? "")))
        .child(h_flex().gap(gap).children(segments.map((state) => div().w(width).h(4).rounded(2).bg(state === "done" ? t.done + "B3" : state === "current" ? color : t.foreground + "14")))),
    )
    .child(
      h_flex()
        .w(ROW_ACTION)
        .flex_none()
        .justify_end()
        .when(action != null, (el) => el.child(action))
        .when(action == null && why != null, (el) => el.child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.dim).child(why))),
    );
}

export function prRow(id, { avatar: face, title, where, checks, review, onClick }, t) {
  return rowBox(id, 52, t)
    .hover((s) => s.bg(t.foreground + "0A"))
    .on_click((_e, cx) => onClick?.(cx))
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(div().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(t.foreground).child(title))
        .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.unknown).child(where ?? "")),
    )
    .child(h_flex().w(ROW_COLUMN).flex_none().gap(6).items_center().child(icon(checks.icon, { size: 13, color: checks.color })).child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.muted).child(checks.text)))
    .child(h_flex().w(ROW_COLUMN).flex_none().justify_end().when(review != null, (el) => el.child(chip(review.label, { tone: review.tone }, t))));
}

export function taskRow(id, { ring, title, code, codeFont, meta, right, hovered = false, onHover, onClick }, t) {
  return rowBox(id, 54, t)
    .gap(11)
    .when(hovered, (el) => el.bg(t.foreground + "0A"))
    .when(onHover != null, (el) => el.on_hover((on, cx) => onHover(on, cx)))
    .on_click((_e, cx) => onClick?.(cx))
    .child(div().size(14).flex_none().rounded(7).border(1.5).border_color(ring))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(3)
        .child(div().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(t.foreground).child(title))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .min_w(0)
            .child(div().flex_none().when(codeFont != null, (c) => c.font_family(codeFont)).text_size(TEXT.md).text_color(t.dim).child(code ?? ""))
            .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.unknown).child(meta ?? "")),
        ),
    )
    .when(right != null, (el) => el.child(right));
}

export function logLine(id, { time, who, what, color, note, font }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .gap(12)
    .items_center()
    .when(font != null, (el) => el.font_family(font))
    .text_size(TEXT.base)
    .line_height("20px")
    .child(div().w(40).flex_none().text_color(t.dim).child(time))
    .child(div().w(122).flex_none().truncate().text_color(t.muted).child(who))
    .child(div().w(76).flex_none().truncate().text_color(color).child(what))
    .child(div().flex_1().min_w(0).truncate().text_color(t.unknown).child(note ?? ""));
}

export function columnHead({ color, label, count }, t) {
  return h_flex()
    .flex_none()
    .h(CARD_HEADER)
    .pl(14)
    .pr(10)
    .gap(8)
    .items_center()
    .child(statusDot(color, { size: 8 }))
    .child(div().min_w(0).truncate().text_size(TEXT.xl).font_medium().text_color(t.muted).child(label))
    .child(div().flex_none().text_size(TEXT.base).text_color(t.dim).child(String(count)));
}

export function meta({ icon: iconName, iconColor, text, color }, t) {
  return h_flex()
    .min_w(0)
    .gap(4)
    .items_center()
    .child(icon(iconName, { size: ICON_SIZE.sm, color: iconColor ?? t.unknown }))
    .child(div().min_w(0).truncate().text_size(TEXT.md).text_color(color ?? t.unknown).child(text));
}

export function taskCard(id, { code, codeFont, top = [], title, meta: lines = [], footer = null, hovered = false, open = false, onHover, onClick }, t) {
  let line = t.foreground + "0F";
  if (open) line = t.accent;
  else if (hovered) line = t.foreground + "1F";
  return v_flex()
    .id(id)
    .flex_none()
    .p(12)
    .gap(8)
    .rounded(10)
    .bg(hovered ? t.selected : t.raised)
    .border_1()
    .border_color(line)
    .when(onHover != null, (el) => el.on_hover((on, cx) => onHover(on, cx)))
    .on_click((_e, cx) => onClick?.(cx))
    .child(
      h_flex()
        .h(22)
        .gap(6)
        .items_center()
        .child(div().flex_none().when(codeFont != null, (c) => c.font_family(codeFont)).text_size(TEXT.md).font_semibold().text_color(t.accent).child(code))
        .children(top),
    )
    .child(div().text_size(TEXT.xl).font_medium().text_color(t.foreground).child(title))
    .when(lines.length > 0, (el) => el.child(h_flex().min_w(0).gap(10).items_center().children(lines)))
    .when(footer != null, (el) => el.child(v_flex().gap(8).child(div().h(1).flex_none().bg(t.foreground + "0A")).child(footer)));
}

export function sheet(id, t) {
  return v_flex().id(id).bg(t.surface).border_1().border_color(t.foreground + "1F").rounded(14).shadow_lg().overflow_hidden();
}

export function sheetBar(items) {
  return h_flex().flex_none().h(50).px(10).gap(6).items_center().children(items.filter(Boolean));
}

export function spaceCard(id, { avatar: face, name, line, action }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .p(12)
    .gap(10)
    .items_center()
    .rounded(10)
    .bg(t.foreground + "06")
    .border_1()
    .border_color(t.foreground + "0F")
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(div().min_w(0).truncate().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(name))
        .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(t.unknown).child(line ?? "")),
    )
    .when(action != null, (el) => el.child(action));
}

export function confirmCard(id, { icon: iconName = "circle-alert", title, note = null, problem = null, tone = "accent", actions = [] }, t) {
  const color = toneColor(tone, t);
  return v_flex()
    .id(id)
    .flex_none()
    .gap(8)
    .p(12)
    .rounded(10)
    .bg(color + "0F")
    .border_1()
    .border_color(color + "59")
    .child(
      h_flex()
        .gap(8)
        .items_start()
        .child(h_flex().h(18).flex_none().items_center().child(icon(iconName, { size: ICON_SIZE.lg, color })))
        .child(div().flex_1().min_w(0).text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(title)),
    )
    .when(note != null, (el) => el.child(div().text_size(TEXT.base).text_color(t.muted).child(note)))
    .when(problem != null, (el) => el.child(div().text_size(TEXT.base).text_color(t.blocked).child(problem)))
    .when(actions.filter(Boolean).length > 0, (el) => el.child(h_flex().gap(6).justify_end().children(actions.filter(Boolean))));
}

export function commentRow(id, { avatar: face, who, time = null, body }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .gap(10)
    .items_start()
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(3)
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(div().min_w(0).truncate().text_size(TEXT.base).font_semibold().text_color(t.foreground).child(who))
            .when(time != null, (el) => el.child(div().flex_none().text_size(TEXT.md).text_color(t.dim).child(time))),
        )
        .child(div().text_size(TEXT.xl).line_height("19px").text_color(t.foreground + "DB").child(body)),
    );
}

export const AGENT_ROW = 54;
export const SPACE_ROW = { plain: 36, branch: 48 };
export const WORKTREE_ROW = { plain: 34, lane: 48 };
export const FOLDER_BAND = 28;
export const RAIL_TILE = 40;
export const TREE_RAIL = { x: 16, tie: 17, width: 1.5, text: 40 };
const SPACE_AVATAR = 22;
const AGENT_AVATAR = 30;
const ROW_HOVER = "0A";
const RAIL_FADED = "55";
const NODE_FADED = "AA";

export const withAlpha = (color, alpha) => (typeof color === "string" && color.length === 7 && color.startsWith("#") ? color + alpha : color);

function counts({ ahead = 0, behind = 0 }, t) {
  const one = (name, value) => h_flex().flex_none().gap(2).items_center().child(icon(name, { size: ICON_SIZE.sm, color: t.unknown })).child(div().text_size(TEXT.sm).text_color(t.unknown).child(String(value)));
  return h_flex()
    .flex_none()
    .gap(6)
    .items_center()
    .when(ahead > 0, (el) => el.child(one("arrow-up", ahead)))
    .when(behind > 0, (el) => el.child(one("arrow-down", behind)));
}

export const SECTION_HEAD = 26;
export const GROUP_HEAD = 30;

export function sectionHead(id, { label, count, open = true, alert = false, onClick }, t) {
  return h_flex()
    .id(id)
    .h(SECTION_HEAD)
    .flex_none()
    .pt(4)
    .px(10)
    .gap(6)
    .items_center()
    .rounded(6)
    .when(onClick != null, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.foreground + ROW_HOVER))
        .on_click((_e, cx) => onClick(cx)),
    )
    .child(div().flex_none().text_size(TEXT.sm).font_semibold().text_color(alert ? t.blocked : t.unknown).child(label.toUpperCase()))
    .child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(String(count)))
    .child(div().flex_1())
    .when(onClick != null, (el) => el.child(icon(open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm, color: t.dim })));
}

export function groupHead(id, { name, look, count, open = true, urgent = null, onClick }, t) {
  return h_flex()
    .id(id)
    .h(GROUP_HEAD)
    .flex_none()
    .pt(4)
    .px(8)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .hover((s) => s.bg(t.foreground + ROW_HOVER))
    .on_click((_e, cx) => onClick?.(cx))
    .child(avatar(name, look, { size: 18, radius: 5, textSize: 10 }))
    .child(div().min_w(0).truncate().text_size(TEXT.base).font_semibold().text_color(t.muted).child(name))
    .child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(String(count)))
    .child(div().flex_1())
    .when(!open && urgent != null && t[urgent] != null, (el) => el.child(statusDot(t[urgent], { size: 6 })))
    .child(icon(open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm, color: t.dim }));
}

function answerButton(id, { label = null, key, accent = false, tooltip, onClick }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(22)
    .px(7)
    .gap(5)
    .items_center()
    .rounded(6)
    .bg(accent ? t.accent + "1F" : t.foreground + "0F")
    .hover((s) => s.bg(accent ? t.accent + "33" : t.foreground + "1A"))
    .tooltip(tooltip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick?.(cx);
    })
    .when(label != null, (el) => el.child(div().text_size(TEXT.md).font_medium().text_color(accent ? t.accent : t.foreground).child(label)))
    .child(div().text_size(TEXT.sm).text_color(accent ? t.accent + "B3" : t.muted).child(key));
}

export function answerButtons(id, { onInterrupt, onApprove, keys = ["esc", "Enter"] }, t) {
  return h_flex()
    .flex_none()
    .gap(4)
    .items_center()
    .child(answerButton(`${id}-esc`, { label: keys[0] === "esc" ? null : "Interrupt", key: keys[0], tooltip: "Interrupt (Esc)", onClick: onInterrupt }, t))
    .when(onApprove != null, (el) => el.child(answerButton(`${id}-enter`, { label: "Approve", key: keys[1], accent: true, tooltip: "Approve (Enter)", onClick: onApprove }, t)));
}

export function keyHint({ keys, label = "", tone = null, font = null }, t) {
  const color = tone === "accent" ? t.accent : tone === "dim" ? t.dim : t.muted;
  return div()
    .flex_none()
    .when(font != null, (el) => el.font_family(font))
    .text_size(TEXT.md)
    .text_color(color)
    .child(label ? `${keys} ${label}` : keys);
}

export const MACHINE_HEAD = 30;

export function machineHead(id, { name, local = false, note = null, open = true, connect = null, warn = null, onAdd = null, onClick }, t) {
  return h_flex()
    .id(id)
    .h(MACHINE_HEAD)
    .flex_none()
    .px(8)
    .gap(8)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .hover((s) => s.bg(t.foreground + ROW_HOVER))
    .on_click((_e, cx) => onClick?.(cx))
    .child(icon(local ? "monitor" : "server", { size: ICON_SIZE.md, color: t.muted }))
    .child(div().min_w(0).truncate().text_size(TEXT.base).font_semibold().text_color(t.muted).child(name))
    .when(note != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t[note.tone] ?? t.unknown).child(note.text)))
    .child(div().flex_1())
    .when(connect != null, (el) =>
      el.child(
        h_flex()
          .id(`${id}-connect`)
          .flex_none()
          .h(22)
          .px(8)
          .items_center()
          .rounded(6)
          .bg(t.accent + "1F")
          .text_size(TEXT.md)
          .font_medium()
          .text_color(connect.error ? t.blocked : t.accent)
          .when(connect.tooltip != null, (b) => b.tooltip(connect.tooltip))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            connect.onClick?.(cx);
          })
          .child(connect.label),
      ),
    )
    .when(warn != null, (el) =>
      el.child(
        div()
          .id(`${id}-warn`)
          .flex_none()
          .tooltip(warn.tooltip)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            warn.onClick?.(cx);
          })
          .child(icon("triangle-alert", { size: ICON_SIZE.sm, color: t.accent })),
      ),
    )
    .when(onAdd != null, (el) => el.child(iconButton(`${id}-add`, { icon: "plus", tooltip: "New space there", size: "xs", color: t.dim, stop: true, onClick: onAdd }, t)))
    .child(icon(open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm, color: t.dim }));
}

export function commandRow(id, { text, font = null, onCopy }, t) {
  return h_flex()
    .id(id)
    .h(34)
    .flex_none()
    .mx(4)
    .pl(10)
    .pr(4)
    .gap(6)
    .items_center()
    .rounded(8)
    .bg(t.foreground + "08")
    .child(div().min_w(0).truncate().when(font != null, (el) => el.font_family(font)).text_size(TEXT.md).text_color(t.muted).child(text))
    .child(div().flex_1())
    .child(button(`${id}-copy`, { label: "Copy", variant: "secondary", size: "sm", onClick: onCopy }, t));
}

export const CODE_BLOCK = { head: 28, line: 21, text: 13, pad: 8, lines: 40 };

export const codeHeight = (lines) => Math.min(Math.max(lines, 1), CODE_BLOCK.lines) * CODE_BLOCK.line + CODE_BLOCK.pad * 2;

export function codeSyntax(t, { markdown = false } = {}) {
  const code = { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6, boolean: t.ansi1 };
  return markdown ? { ...code, heading: t.accent, strong: t.foreground, code: t.ansi2, quote: t.dim, list: t.ansi5, link: t.ansi4 } : code;
}

export function codeBlock(id, { label = "", lines = 1, body, copied = false, marked = false, onCopy }, t) {
  return v_flex()
    .id(id)
    .w_full()
    .flex_none()
    .overflow_hidden()
    .rounded(RADIUS.round)
    .bg(t.surface)
    .border_1()
    .border_color(marked ? t.selection : t.border)
    .child(
      h_flex()
        .id(`${id}-head`)
        .h(CODE_BLOCK.head)
        .flex_none()
        .pl(12)
        .pr(4)
        .gap(8)
        .items_center()
        .border_b_1()
        .border_color(marked ? t.selection : t.border)
        .when(marked, (el) => el.bg(t.selection))
        .child(div().flex_1().min_w(0).truncate().text_size(TEXT.sm).text_color(t.dim).child(label))
        .child(button(`${id}-copy`, { label: copied ? "Copied" : "Copy", icon: copied ? "check" : "copy", variant: "ghost", size: "sm", stop: true, onClick: onCopy }, t)),
    )
    .child(div().id(`${id}-body`).w_full().flex_none().h(codeHeight(lines)).px(12).py(CODE_BLOCK.pad).child(body));
}

export function noticeBar(id, { text, tone = "working", actions = [] }, t) {
  const color = toneColor(tone, t);
  return h_flex()
    .id(id)
    .flex_none()
    .w_full()
    .min_h(34)
    .pl(12)
    .pr(6)
    .py(4)
    .gap(8)
    .items_center()
    .bg(color + "14")
    .border_b_1()
    .border_color(color + "66")
    .child(icon("triangle-alert", { size: ICON_SIZE.md, color }))
    .child(div().flex_1().min_w(0).text_size(TEXT.base).text_color(t.foreground).child(text))
    .children(actions);
}

export function agentAvatar({ name, look, program }, t) {
  const badge = programIcon(program, { size: ICON_SIZE.md }, t);
  return div()
    .relative()
    .size(AGENT_AVATAR)
    .flex_none()
    .child(avatar(name, look, { size: AGENT_AVATAR, radius: 8, textSize: TEXT.base }))
    .when(badge != null, (el) => el.child(h_flex().absolute().left(17).top(19).w(17).h(14).rounded(4).bg(t.canvas).items_center().justify_center().child(badge)));
}

export function agentRow(id, { avatar: face, name, machine = null, chip: badge = null, aside = [], time = null, timeColor = null, title, titleColor = null, selected = false }, t) {
  return h_flex()
    .id(id)
    .h(AGENT_ROW)
    .flex_none()
    .px(8)
    .gap(11)
    .items_center()
    .rounded(10)
    .cursor_pointer()
    .when(selected, (el) => el.bg(t.foreground + "0F"))
    .when(!selected, (el) => el.hover((s) => s.bg(t.foreground + ROW_HOVER)))
    .child(face)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(2)
        .child(
          h_flex()
            .min_w(0)
            .gap(8)
            .items_center()
            .child(div().min_w(0).truncate().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(name))
            .when(machine != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(machine)))
            .when(badge != null, (el) => el.child(badge))
            .child(div().flex_1())
            .children(aside)
            .when(time != null, (el) => el.child(div().flex_none().text_size(TEXT.base).text_color(timeColor ?? t.dim).child(time))),
        )
        .child(div().min_w(0).truncate().text_size(TEXT.base).text_color(titleColor ?? t.unknown).child(title)),
    );
}

export function spaceRow(id, { avatar: face, name, open = true, branch = "", pinned = false, extra = null, ahead = 0, behind = 0, note = null, status = null, chevron = null, selected = false, flat = false, rail = null }, t) {
  const height = branch ? SPACE_ROW.branch : SPACE_ROW.plain;
  const below = (height + SPACE_AVATAR) / 2;
  return h_flex()
    .id(id)
    .relative()
    .h(height)
    .flex_none()
    .pl(flat ? 10 : 6)
    .pr(flat ? 10 : 8)
    .gap(8)
    .items_center()
    .when(!flat, (el) => el.rounded(8))
    .when(!selected, (el) => el.hover((s) => s.bg(t.foreground + ROW_HOVER)))
    .child(spaceMark(face.name, { fill: face.fill, letter: face.letter }, { kind: face.kind, size: SPACE_AVATAR, radius: 6, textSize: TEXT.sm }))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(1)
        .child(div().min_w(0).truncate().text_size(TEXT.xl).line_height("18px").font_semibold().text_color(open ? t.foreground : t.unknown).child(markOf(name).name))
        .when(Boolean(branch), (el) => el.child(div().min_w(0).truncate().text_size(TEXT.md).line_height("16px").text_color(t.unknown).child(branch))),
    )
    .when(pinned, (el) => el.child(icon("pin", { size: ICON_SIZE.md, color: t.unknown })))
    .when(extra != null, (el) => el.child(extra))
    .when(extra == null && (ahead > 0 || behind > 0), (el) => el.child(counts({ ahead, behind }, t)))
    .when(extra == null && note != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t.unknown).child(note)))
    .when(Boolean(status) && !flat, (el) => el.child(statusDot(t[status] ?? t.unknown)))
    .when(chevron != null, (el) => el.child(chevron))
    .when(rail != null && !flat, (el) => el.child(div().absolute().left(TREE_RAIL.x).top(below).w(TREE_RAIL.width).h(height - below).bg(rail)))
    .when(Boolean(status) && flat, (el) => el.child(div().absolute().left(0).top(0).w(3).h(height).bg(t[status] ?? t.unknown)));
}

function laneLine(lane, t) {
  return h_flex()
    .h(15)
    .flex_none()
    .min_w(0)
    .items_center()
    .gap(3)
    .truncate()
    .text_size(TEXT.sm)
    .child(div().flex_none().text_color(lane.color ?? t.muted).child(lane.text))
    .when(Boolean(lane.why), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.unknown).child(`· ${lane.why}`)));
}

export function worktreeRow(id, { name, node = "closed", color, status = null, ground, above = false, last = false, lane = null, mark = null, ahead = 0, behind = 0, hovered = false, blocks = false }, t) {
  const height = lane ? WORKTREE_ROW.lane : WORKTREE_ROW.plain;
  const active = node === "active";
  const faded = withAlpha(color, RAIL_FADED);
  const tie = TREE_RAIL.tie;
  const live = status && status !== "idle" ? t[status] : null;
  const nameColor = active ? t.foreground : node === "open" ? t.muted : t.unknown;
  const text = [
    h_flex()
      .h(18)
      .flex_none()
      .gap(8)
      .items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.lg).line_height("18px").when(active, (el) => el.font_medium()).text_color(nameColor).child(name))
      .when(mark != null, (el) => el.child(div().id(`${id}-mark`).flex_none().when(mark.tooltip != null, (box) => box.tooltip(mark.tooltip)).child(chip(mark.label, { tone: mark.tone, size: "xs" }, t))))
      .when(ahead > 0 || behind > 0, (el) => el.child(counts({ ahead, behind }, t))),
    ...(lane ? [laneLine(lane, t)] : []),
  ];
  if (blocks) {
    return v_flex()
      .id(id)
      .relative()
      .h(height)
      .flex_none()
      .pl(TREE_RAIL.text)
      .pr(10)
      .pt(8)
      .when(hovered && !active, (el) => el.child(div().absolute().left(30).right(6).top(2).bottom(2).rounded(7).bg(t.foreground + ROW_HOVER)))
      .when(node !== "closed" && Boolean(status), (el) => el.child(div().absolute().left(0).top(0).w(3).h(height).bg(t[status] ?? t.unknown)))
      .children(text);
  }
  const marker = active
    ? [
        div().absolute().left(24).top(tie - 7).size(14).rounded(7).border(1.5).border_color(color).bg(ground ?? t.raised),
        icon("center-dot", { size: 14, color: live ?? color }).absolute().left(24).top(tie - 7),
      ]
    : node === "open"
      ? [div().absolute().left(27).top(tie - 4).size(8).rounded(4).bg(live ?? withAlpha(color, NODE_FADED))]
      : [div().absolute().left(27).top(tie - 4).size(8).rounded(4).bg(t.surface).border(1.5).border_color(withAlpha(color, NODE_FADED))];
  return v_flex()
    .id(id)
    .relative()
    .h(height)
    .flex_none()
    .pl(TREE_RAIL.text)
    .pr(8)
    .pt(8)
    .rounded(8)
    .when(hovered && !active, (el) => el.child(div().absolute().left(36).right(0).top(2).bottom(2).rounded(7).bg(t.foreground + ROW_HOVER)))
    .when(!last, (el) => el.child(div().absolute().left(TREE_RAIL.x).top(above ? 0 : tie).w(TREE_RAIL.width).h(above ? height : height - tie).bg(above ? color : faded)))
    .child(div().absolute().left(TREE_RAIL.x).top(0).w(11).h(tie + TREE_RAIL.width).border_l(TREE_RAIL.width).border_b(TREE_RAIL.width).border_color(active ? color : faded).rounded_bl(8))
    .children(marker)
    .children(text);
}

export function folderBand(id, { color, name, count = null, alert = null, folded = false, pinned = false }, t) {
  return h_flex()
    .id(id)
    .h(FOLDER_BAND)
    .flex_none()
    .px(8)
    .gap(8)
    .items_center()
    .rounded(8)
    .hover((s) => s.bg(t.foreground + "0F"))
    .child(icon("folder", { size: 13, color }))
    .child(div().flex_1().min_w(0).truncate().text_size(TEXT.lg).line_height("18px").font_semibold().text_color(t.foreground).child(name))
    .when(pinned, (el) => el.child(icon("pin", { size: ICON_SIZE.md, color: t.unknown })))
    .when(alert != null, (el) =>
      el.child(h_flex().flex_none().gap(6).items_center().child(div().text_size(TEXT.sm).text_color(alert.color).child(alert.text)).child(statusDot(alert.color, { size: 6 }))),
    )
    .when(alert == null && count != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t.unknown).child(String(count))))
    .child(icon(folded ? "chevron-right" : "chevron-down", { size: ICON_SIZE.md, color: t.unknown }));
}

export function railTile(id, { icon: iconName, tooltip, selected = false, badge = null, onClick, onMenu }, t) {
  return div()
    .id(id)
    .relative()
    .size(RAIL_TILE)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(11)
    .text_color(selected ? t.foreground : t.muted)
    .when(selected, (el) => el.bg(t.foreground + "14").border_1().border_color(t.foreground + "1F"))
    .when(!selected, (el) => el.hover((s) => s.bg(t.foreground + ROW_HOVER).text_color(t.foreground)))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .when(onMenu != null, (el) => el.on_mouse_down("right", (_e, cx) => onMenu(cx)))
    .on_click((_e, cx) => onClick?.(cx))
    .child(icon(iconName, { size: 19 }))
    .when(badge != null, (el) => el.child(statusDot(badge, { size: 13 }).absolute().left(24).top(5).border(2).border_color(t.surface)));
}

function usageBar({ percent, tone = null, mark = null }, t) {
  return div()
    .relative()
    .flex_1()
    .min_w(0)
    .h(4)
    .rounded(2)
    .bg(t.foreground + "14")
    .when(percent > 0, (el) => el.child(div().absolute().left(0).top(0).h(4).w(`${Math.min(100, percent)}%`).rounded(2).bg(tone == null ? t.muted : t[tone])))
    .when(mark != null, (el) => el.child(div().absolute().left(`${Math.min(99, mark)}%`).top(-2).w(1.5).h(8).bg(t.foreground)));
}

export const USAGE_ROW = 26;

export function usageRow(id, { icon: picture, value, percent = null, tone = null, left = null, old = false, narrow = false, tooltip, onClick }, t) {
  const program = programIcon({ icon: picture }, {}, t);
  return h_flex()
    .id(id)
    .h(USAGE_ROW)
    .flex_none()
    .items_center()
    .text_size(TEXT.sm)
    .cursor_pointer()
    .hover((s) => s.bg(t.foreground + ROW_HOVER))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(old, (el) => el.opacity(0.5))
    .on_click((_e, cx) => onClick?.(cx))
    .when(narrow, (el) =>
      el.justify_center().child(
        div()
          .relative()
          .size(ICON_SIZE.lg)
          .flex_none()
          .child(program)
          .when(tone != null, (box) => box.child(statusDot(t[tone]).absolute().top(-3).right(-4))),
      ),
    )
    .when(!narrow, (el) =>
      el
        .px(14)
        .gap(8)
        .child(program)
        .child(usageBar({ percent, tone }, t))
        .child(h_flex().w(32).flex_none().justify_end().text_color(tone == null ? t.muted : t[tone]).child(value))
        .child(h_flex().w(26).flex_none().justify_end().text_color(t.dim).child(left ?? "")),
    );
}

export function limitRow(id, { height = 42, label, value, percent = null, tone = null, mark = null, note = null, old = false }, t) {
  return v_flex()
    .id(id)
    .h(height)
    .flex_none()
    .gap(6)
    .when(old, (el) => el.opacity(0.5))
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(TEXT.base)
        .line_height("18px")
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(label))
        .when(note != null, (el) => el.child(div().flex_none().text_size(TEXT.sm).text_color(t.dim).child(note ?? "")))
        .child(h_flex().w(34).flex_none().justify_end().text_color(tone == null ? t.foreground : t[tone]).child(value)),
    )
    .child(h_flex().h(8).flex_none().items_center().child(usageBar({ percent, tone, mark }, t)));
}

export const NODE_WIDTH = 300;
const NODE_LABEL = 16;
export const PORT = { dot: 10, under: 14, hit: 22 };
export const EDGE = { width: 1.5, selected: 2, dash: [5, 5], bend: 48 };
export const NODE_ICON = {
  start: "play",
  agent: "bot",
  continue: "bot",
  run: "terminal",
  approve: "flag",
  condition: "git-fork",
  schedule: "clock",
  webhook: "webhook",
  event: "zap",
  file: "file-plus",
  notify: "bell",
  write: "file-pen",
  comment: "message-square",
};

const NODE_LOOK = {
  idle: { line: (t) => t.foreground + "14", width: 1 },
  selected: { line: (t) => t.accent + "66", width: 1.5 },
  running: { line: (t) => t.working, width: 1.5, icon: "loader-circle", tone: (t) => t.working, spin: true },
  done: { line: (t) => t.foreground + "14", width: 1, icon: "check", tone: (t) => t.done },
  failed: { line: (t) => t.blocked, width: 1.5, icon: "circle-x", tone: (t) => t.blocked },
  waiting: { line: (t) => t.blocked, width: 1.5, tone: (t) => t.blocked },
  skipped: { line: (t) => t.foreground + "14", width: 1, fade: 0.5 },
  missed: { line: (t) => t.foreground + "14", width: 1, tone: (t) => t.blocked },
};

export function edgeLook(state, t) {
  if (state === "done") return { color: t.done + "99", width: EDGE.width, dash: null };
  if (state === "running") return { color: t.working, width: EDGE.width, dash: EDGE.dash };
  if (state === "selected") return { color: t.accent, width: EDGE.selected, dash: null };
  if (state === "pulling") return { color: t.accent, width: EDGE.width, dash: EDGE.dash };
  if (state === "refused") return { color: t.blocked, width: EDGE.width, dash: EDGE.dash };
  if (state === "delete") return { color: t.blocked, width: EDGE.selected, dash: null };
  if (state === "faded") return { color: t.dim + "80", width: EDGE.width, dash: EDGE.dash };
  return { color: t.dim, width: EDGE.width, dash: EDGE.dash };
}

function diamondPort(state, t, z) {
  const filled = ["connected", "target", "under"].includes(state);
  const color = state === "connected" ? t.muted : state === "target" || state === "under" ? t.accent : state === "refused" ? t.blocked : t.dim;
  return icon(filled ? "diamond-fill" : "diamond", { size: ((state === "under" ? PORT.under : PORT.dot) + 2) * z, color });
}

export function port(id, { state = "idle", shape = "text", onMouseDown, onMouseUp, onHover } = {}, t, z = 1) {
  const hit = PORT.hit * Math.max(1, Math.min(z, 2));
  const dot = (size) => div().size(size * z).flex_none().rounded((shape === "image" ? 3 : size) * z);
  const shown =
    shape === "file"
      ? diamondPort(state, t, z)
      : state === "connected"
        ? dot(PORT.dot).bg(t.muted)
        : state === "target"
          ? dot(PORT.dot).bg(t.accent)
          : state === "under"
            ? dot(PORT.under).bg(t.accent)
            : state === "refused"
              ? dot(PORT.dot).bg(t.raised).border(1.5).border_color(t.blocked)
              : dot(PORT.dot).bg(t.raised).border(1.5).border_color(t.dim);
  return h_flex()
    .id(id)
    .size(hit)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(hit)
    .when(state === "under", (el) => el.bg(t.accent + "4D"))
    .when(state === "dimmed", (el) => el.opacity(0.25))
    .when(state === "hidden", (el) => el.opacity(0))
    .when(onMouseDown != null, (el) => el.on_mouse_down("left", (event, cx) => onMouseDown(event, cx)))
    .when(onMouseUp != null, (el) => el.on_mouse_up("left", (event, cx) => onMouseUp(event, cx)))
    .when(onHover != null, (el) => el.on_hover((on, cx) => onHover(on, cx)))
    .child(shown);
}

export function nodeField(content, t, { z = 1, rows = 3, focused = false, mono = null, bare = false } = {}) {
  if (bare) return div().size_full().overflow_hidden().child(content);
  return v_flex()
    .w_full()
    .h((rows * 18 + 16) * z)
    .p(8 * z)
    .rounded(7 * z)
    .bg(t.background)
    .border_1()
    .border_color(focused ? t.accent + "B3" : t.foreground + "14")
    .text_size((mono ? 12 : 12.5) * z)
    .text_color(t.foreground)
    .when(mono != null, (el) => el.font_family(mono))
    .overflow_hidden()
    .child(content);
}

export function textareaField(state, t, options = {}) {
  const area = Textarea.new(state);
  return nodeField(options.token ? area.token(options.token) : area, t, options);
}

export function templateChip(id, { label, problem = null, selected = false, height = 18, font = null }, t, z = 1) {
  const bad = problem != null;
  const tone = bad ? t.blocked : t.accent;
  return h_flex()
    .id(id)
    .flex_none()
    .h(Math.min(18 * z, height))
    .px(5 * z)
    .items_center()
    .rounded(4 * z)
    .bg(selected ? tone : tone + "24")
    .text_size(11.5 * z)
    .text_color(selected ? t.background : tone)
    .when(font != null, (el) => el.font_family(font))
    .when(bad, (el) => el.tooltip(problem))
    .child(label);
}

export const REF_MENU = { width: 300, row: 28, head: 22, foot: 33, pad: 12 };

export function refMenuHeight(groups) {
  return REF_MENU.pad + groups.reduce((sum, group) => sum + REF_MENU.head + group.items.length * REF_MENU.row, 0) + REF_MENU.foot;
}

export function refMenu(id, { groups = [], index = 0, font = null, onPick }, t) {
  let at = -1;
  const rows = [];
  for (const group of groups) {
    rows.push(menuHead(group.label, {}, t));
    for (const item of group.items) {
      at += 1;
      const on = at === index;
      rows.push(
        h_flex()
          .id(`${id}-${at}`)
          .h(REF_MENU.row)
          .flex_none()
          .px(8)
          .gap(8)
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .when(on, (el) => el.bg(t.foreground + "0F"))
          .hover((style) => style.bg(t.foreground + "0D"))
          .on_click((_event, cx) => onPick(item.ref, cx))
          .child(div().flex_none().when(font != null, (el) => el.font_family(font)).text_size(TEXT.base).text_color(on ? t.foreground : t.muted).child(item.ref))
          .child(div().flex_1())
          .child(div().min_w(0).truncate().text_size(TEXT.sm).text_color(t.unknown).child(item.hint ?? "")),
      );
    }
  }
  return popover(v_flex().id(id).w(REF_MENU.width).p(6), t)
    .children(rows.length ? rows : [div().p(8).text_size(TEXT.base).text_color(t.unknown).child("Nothing this step can use matches")])
    .child(div().w_full().h(1).my(4).bg(t.foreground + "0A"))
    .child(
      h_flex()
        .h(24)
        .px(8)
        .items_center()
        .child(div().when(font != null, (el) => el.font_family(font)).text_size(TEXT.xs).text_color(t.unknown).child("type to filter · ↵ insert · esc close")),
    );
}

export const NODE_IMAGE_H = 150;

function resultFile(id, { icon: iconName = "file-text", name, onOpen }, t, z, font) {
  return h_flex()
    .w_full()
    .h(18 * z)
    .gap(6 * z)
    .items_center()
    .child(icon(iconName, { size: 12 * z, color: t.unknown }))
    .child(div().flex_1().min_w(0).truncate().when(font != null, (el) => el.font_family(font)).text_size(TEXT.md * z).text_color(t.muted).child(name))
    .when(onOpen != null, (el) =>
      el.child(
        div()
          .id(id)
          .flex_none()
          .cursor_pointer()
          .text_size(TEXT.sm * z)
          .font_medium()
          .text_color(t.accent)
          .child("Open")
          .on_click((_event, cx) => onOpen(cx)),
      ),
    );
}

export function nodeResult({ head = "RESULT", text, color, fields = null, back = null, image: shot = null, file = null, font = null }, t, z = 1) {
  const top = h_flex()
    .w_full()
    .items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(TEXT.xs * z).font_medium().text_color(t.unknown).child(head))
    .when(back != null, (el) =>
      el.child(
        div()
          .id(back.id)
          .flex_none()
          .cursor_pointer()
          .text_size(TEXT.sm * z)
          .font_medium()
          .text_color(t.accent)
          .child(back.label)
          .on_click((_event, cx) => back.onClick(cx)),
      ),
    );
  const box = v_flex()
    .w_full()
    .gap(4 * z)
    .child(div().w_full().h(1).bg(t.foreground + "0A"))
    .child(top);
  if (shot != null)
    return box
      .child(image(shot.path).w_full().h(NODE_IMAGE_H * z).rounded(7 * z).border_1().border_color(t.foreground + "14"))
      .child(resultFile(shot.openId, { icon: "image", name: shot.name, onOpen: shot.onOpen }, t, z, font));
  if (file != null) return box.child(resultFile(file.openId, { icon: file.icon ?? "file-text", name: file.name, onOpen: file.onOpen }, t, z, font));
  return box
    .when(fields == null, (el) => el.child(div().w_full().text_size(12 * z).text_color(color ?? t.muted).child(text ?? "")))
    .when(fields != null, (el) =>
      el.children(
        Object.entries(fields ?? {}).map(([name, value]) =>
          h_flex()
            .w_full()
            .gap(8 * z)
            .text_size(12 * z)
            .child(div().flex_none().text_color(t.foreground).child(name))
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(value == null ? "" : String(value))),
        ),
      ),
    );
}

export const HISTORY_DOT = { slot: 14, dot: 8 };

function historyDot(id, { tone = "unknown", hollow = false, shown = false, tooltip = null, onClick = null }, t, z) {
  const dot = div()
    .size(HISTORY_DOT.dot * z)
    .flex_none()
    .rounded(HISTORY_DOT.dot * z)
    .when(hollow, (el) => el.border(1.5).border_color(t.dim))
    .when(!hollow, (el) => el.bg(t[tone] ?? t.unknown));
  return h_flex()
    .id(id)
    .size(HISTORY_DOT.slot * z)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(HISTORY_DOT.slot * z)
    .when(shown, (el) => el.border(1.5).border_color(t.accent))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .when(onClick != null, (el) => el.cursor_pointer().on_click((_event, cx) => onClick(cx)))
    .child(dot);
}

export function historyStrip(id, { dots = [], count = "", font = null }, t, z = 1) {
  return h_flex()
    .id(id)
    .w_full()
    .h(HISTORY_DOT.slot * z)
    .gap(1 * z)
    .items_center()
    .children(dots.map((dot, index) => historyDot(`${id}-${index}`, dot, t, z)))
    .child(div().flex_1())
    .child(div().flex_none().when(font != null, (el) => el.font_family(font)).text_size(TEXT.xs * z).text_color(t.unknown).child(count));
}

export function nodeButton(id, { label, icon: iconName, variant = "secondary", disabled = false, loading = false, fill = true, onClick }, t, z = 1) {
  const primary = variant === "primary";
  const danger = variant === "danger";
  const text = primary ? t.solid_foreground ?? t.accent_foreground : danger ? t.blocked : t.foreground;
  const glyph = icon(loading ? "loader-circle" : iconName, { size: 12 * z, color: primary ? text : danger ? t.blocked : t.muted });
  return h_flex()
    .id(id)
    .when(fill, (el) => el.flex_1())
    .when(!fill, (el) => el.flex_none().px(10 * z))
    .h(28 * z)
    .gap(6 * z)
    .items_center()
    .justify_center()
    .rounded(8 * z)
    .bg(primary ? t.solid ?? t.accent : danger ? t.blocked + "1F" : t.foreground + "0D")
    .when(!primary && !danger, (el) => el.border_1().border_color(t.foreground + "14"))
    .when(disabled, (el) => el.opacity(0.4))
    .when(!disabled, (el) => el.hover((s) => s.opacity(0.85)))
    .text_size(12 * z)
    .when(primary, (el) => el.font_semibold())
    .when(!primary, (el) => el.font_medium())
    .text_color(text)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (!disabled && !loading) onClick?.(cx);
    })
    .when(iconName != null || loading, (el) => el.child(loading ? glyph.spin(900) : glyph))
    .child(label);
}

export function agentPicker(id, { program = null, icon: iconName = null, name, model, open = false, onClick }, t, z = 1) {
  const glyph = (program ? programIcon(program, { size: 14 * z, fallback: "bot" }, t) : null) ?? icon(iconName ?? "bot", { size: 13 * z, color: iconName ? t.foreground : t.muted });
  return h_flex()
    .id(id)
    .h(24 * z)
    .gap(6 * z)
    .items_center()
    .child(
      h_flex()
        .id(`${id}-agent`)
        .h(24 * z)
        .px(8 * z)
        .gap(6 * z)
        .items_center()
        .rounded(6 * z)
        .bg(t.foreground + (open ? "17" : "0D"))
        .when(open, (el) => el.border_1().border_color(t.foreground + "24"))
        .hover((s) => s.bg(t.foreground + "17"))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onClick?.(cx))
        .child(glyph)
        .child(div().text_size(12 * z).text_color(t.foreground).child(name))
        .child(icon("chevron-down", { size: 11 * z, color: t.dim })),
    )
    .when(model != null, (el) =>
      el.child(
        h_flex()
          .h(24 * z)
          .px(8 * z)
          .min_w(48 * z)
          .when(typeof model !== "string", (box) => box.w(104 * z))
          .items_center()
          .rounded(6 * z)
          .border_1()
          .border_color(t.foreground + "14")
          .text_size(12 * z)
          .text_color(t.unknown)
          .child(model),
      ),
    );
}

export function nodeShell(id, { kind, name, meta = null, state = "idle", width = NODE_WIDTH, body = [], result = null, actions = null }, t, z = 1) {
  const look = NODE_LOOK[state] ?? NODE_LOOK.idle;
  const tone = look.tone?.(t) ?? t.unknown;
  const iconName = look.icon ?? (state === "waiting" ? "flag" : NODE_ICON[kind] ?? "bot");
  const glyph = icon(iconName, { size: 12 * z, color: look.icon || state === "waiting" ? tone : t.unknown });
  return v_flex()
    .id(id)
    .w(width * z)
    .gap(6 * z)
    .when(look.fade != null, (el) => el.opacity(look.fade))
    .child(
      h_flex()
        .id(`${id}-label`)
        .w_full()
        .h(NODE_LABEL * z)
        .gap(6 * z)
        .items_center()
        .child(look.spin ? glyph.spin(900) : glyph)
        .child(div().min_w(0).truncate().text_size(TEXT.sm * z).font_medium().text_color(t.muted).child(name))
        .child(div().flex_1())
        .when(meta != null, (el) => el.child(div().flex_none().text_size(TEXT.sm * z).text_color(state === "idle" || state === "selected" || state === "done" ? t.unknown : tone).child(meta))),
    )
    .child(
      v_flex()
        .w_full()
        .p(10 * z)
        .gap(8 * z)
        .rounded(10 * z)
        .bg(t.raised)
        .border(look.width)
        .border_color(look.line(t))
        .children(body.filter(Boolean))
        .when(result != null, (el) => el.child(result))
        .when(actions != null, (el) => el.child(h_flex().w_full().gap(8 * z).children([].concat(actions).filter(Boolean)))),
    );
}

export function branchRow(id, { label, taken = null }, t, z = 1) {
  return h_flex()
    .id(id)
    .w_full()
    .h(22 * z)
    .px(8 * z)
    .items_center()
    .rounded(6 * z)
    .bg(taken === true ? t.done + "1A" : t.foreground + "08")
    .when(taken === false, (el) => el.opacity(0.5))
    .text_size(12 * z)
    .text_color(t.foreground)
    .child(label);
}

export function nodeCheck(id, { label, checked = false, onClick }, t, z = 1) {
  return h_flex()
    .id(id)
    .h(22 * z)
    .gap(7 * z)
    .items_center()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => onClick?.(cx))
    .child(
      h_flex()
        .size(14 * z)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(4 * z)
        .when(checked, (el) => el.bg(t.accent))
        .when(!checked, (el) => el.border(1.5).border_color(t.dim))
        .when(checked, (el) => el.child(icon("check", { size: 10 * z, color: t.accent_foreground }))),
    )
    .child(div().text_size(12 * z).text_color(checked ? t.foreground : t.muted).child(label));
}

export function nodeHead(text, t, z = 1) {
  return div().flex_none().text_size(TEXT.xs * z).font_medium().text_color(t.unknown).child(text);
}

export function triggerLine(id, { icon: iconName, text, tone = null }, t, z = 1) {
  const color = tone ? t[tone] : t.muted;
  return h_flex()
    .id(id)
    .w_full()
    .h(16 * z)
    .gap(6 * z)
    .items_center()
    .child(icon(iconName, { size: 12 * z, color }))
    .child(div().min_w(0).truncate().text_size(12 * z).text_color(color).child(text));
}

export function nodeSegment(id, { items, on, onPick }, t, z = 1) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(24 * z)
    .p(2 * z)
    .gap(2 * z)
    .rounded(7 * z)
    .bg(t.foreground + "0D")
    .children(
      items.map((item) => {
        const chosen = item.id === on;
        return h_flex()
          .id(`${id}-${item.id}`)
          .h(20 * z)
          .px(10 * z)
          .items_center()
          .rounded(5 * z)
          .text_size(12 * z)
          .text_color(chosen ? t.foreground : t.muted)
          .when(chosen, (el) => el.bg(t.foreground + "1A").font_medium())
          .when(!chosen, (el) => el.hover((s) => s.bg(t.foreground + "0A").text_color(t.foreground)))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (!chosen) onPick?.(item.id, cx);
          })
          .child(item.label);
      }),
    );
}

export function nodeToggle(id, { label, on = false, width = null, onClick }, t, z = 1) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(24 * z)
    .when(width != null, (el) => el.w(width * z))
    .when(width == null, (el) => el.px(10 * z))
    .items_center()
    .justify_center()
    .rounded(6 * z)
    .border_1()
    .border_color(on ? t.accent + "66" : t.foreground + "14")
    .when(on, (el) => el.bg(t.accent + "1F"))
    .when(!on, (el) => el.hover((s) => s.bg(t.foreground + "0A")))
    .text_size(TEXT.md * z)
    .font_medium()
    .text_color(on ? t.accent : t.unknown)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick?.(cx);
    })
    .child(label);
}

export function spacePicker(id, { head = "RUNS IN", name = null, face = null, open = false, onClick }, t, z = 1) {
  return h_flex()
    .id(id)
    .w_full()
    .h(24 * z)
    .gap(8 * z)
    .items_center()
    .child(nodeHead(head, t, z))
    .child(
      h_flex()
        .id(`${id}-pick`)
        .min_w(0)
        .h(24 * z)
        .px(8 * z)
        .gap(6 * z)
        .items_center()
        .rounded(6 * z)
        .bg(t.foreground + (open ? "17" : "0D"))
        .hover((s) => s.bg(t.foreground + "17"))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick?.(cx);
        })
        .when(face != null, (el) => el.child(face))
        .child(div().min_w(0).truncate().text_size(12 * z).text_color(name ? t.foreground : t.dim).child(name ?? "Pick a space"))
        .child(icon("chevron-down", { size: 11 * z, color: t.dim })),
    );
}

function badgeStep(id, iconName, tooltip, onClick, t, z) {
  return h_flex()
    .id(id)
    .size(18 * z)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(9 * z)
    .bg(t.foreground + "0D")
    .hover((s) => s.bg(t.foreground + "1F"))
    .tooltip(tooltip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    })
    .child(icon(iconName, { size: 11 * z, color: t.muted }));
}

export function edgeBadge(id, { label, selected = false, onClick, onLess, onMore }, t, z = 1) {
  const steps = selected && onLess != null && onMore != null;
  return h_flex()
    .id(id)
    .h(22 * z)
    .px((steps ? 2 : 8) * z)
    .gap((steps ? 2 : 5) * z)
    .items_center()
    .rounded(11 * z)
    .bg(t.raised)
    .border_1()
    .border_color(selected ? t.accent + "80" : t.foreground + "1F")
    .text_size(TEXT.sm * z)
    .text_color(t.muted)
    .when(onClick != null, (el) => el.hover((s) => s.border_color(t.accent + "80")).on_click((_e, cx) => onClick(cx)))
    .when(steps, (el) => el.child(badgeStep(`${id}-less`, "minus", "Fewer times back", onLess, t, z)))
    .child(
      h_flex()
        .h(22 * z)
        .px((steps ? 4 : 0) * z)
        .gap(5 * z)
        .items_center()
        .child(icon("repeat", { size: 11 * z, color: t.muted }))
        .child(label),
    )
    .when(steps, (el) => el.child(badgeStep(`${id}-more`, "plus", "More times back", onMore, t, z)));
}

export function refusal(text, t) {
  return h_flex().flex_none().h(22).px(8).items_center().rounded(6).bg(t.blocked + "1F").text_size(TEXT.md).text_color(t.blocked).child(text);
}

function barButton(id, { icon: iconName, selected = false, tooltip, onClick, size = 26, iconSize = 14 }, t) {
  return h_flex()
    .id(id)
    .size(size)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(size === 34 ? 10 : 7)
    .when(selected, (el) => el.bg(t.selected).border_1().border_color(t.input))
    .when(!selected, (el) => el.hover((s) => s.bg(t.foreground + "0D")))
    .when(tooltip != null, (el) => el.tooltip(tooltip))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => onClick?.(cx))
    .child(icon(iconName, { size: iconSize, color: selected ? t.foreground : t.muted }));
}

const barRule = (t, height = 16) => div().w(1).h(height).flex_none().bg(t.foreground + "14");

export function nodeToolbar(id, { answer = false, answerLabel = "Answer fields", hot = false, onAnswer, onDuplicate, onDelete, onDeleteHover }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .px(4)
    .gap(2)
    .items_center()
    .rounded(10)
    .bg(t.raised)
    .border_1()
    .border_color(t.foreground + "1F")
    .shadow_md()
    .when(answer, (el) => el.child(barButton(`${id}-answer`, { icon: "list-checks", tooltip: answerLabel, onClick: onAnswer }, t)))
    .child(barButton(`${id}-duplicate`, { icon: "copy-plus", tooltip: "Duplicate", onClick: onDuplicate }, t))
    .child(barRule(t))
    .child(
      h_flex()
        .id(`${id}-delete`)
        .size(26)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .when(hot, (el) => el.bg(t.blocked + "1F"))
        .tooltip("Delete")
        .on_hover((on, cx) => onDeleteHover?.(on, cx))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onDelete?.(cx))
        .child(icon("trash-2", { size: 14, color: hot ? t.blocked : t.muted })),
    );
}

export const NOTE_TOOLS = [
  { id: "note", icon: "sticky-note", tooltip: "Note  N" },
  { id: "text", icon: "type", tooltip: "Text  T" },
  { id: "rect", icon: "square", tooltip: "Rectangle  R" },
  { id: "pen", icon: "pen-line", tooltip: "Pen  P" },
];

export function noteTone(tone, t) {
  const color = t[tone] ?? t.accent;
  return { color, fill: tone === "muted" ? t.foreground + "0F" : color + "1F", line: color + "66" };
}

export function stickyNote(id, { text, tone = "accent", w, h, selected = false, editor = null }, t, z = 1) {
  const look = noteTone(tone, t);
  return v_flex()
    .id(id)
    .w(w)
    .h(h)
    .p(10 * z)
    .rounded(8 * z)
    .bg(look.fill)
    .border_1()
    .border_color(selected ? t.accent : look.line)
    .when(selected, (el) => el.border_2())
    .child(editor ?? div().w_full().text_size(TEXT.base * z).line_height(`${17 * z}px`).text_color(text ? t.foreground : t.dim).child(text || "Write a note"));
}

export function noteToolbar(id, { tone = "accent", hot = false, onTone, onDuplicate, onDelete, onDeleteHover }, t) {
  const tones = ["accent", "working", "done", "blocked", "muted"];
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .px(6)
    .gap(4)
    .items_center()
    .rounded(10)
    .bg(t.raised)
    .border_1()
    .border_color(t.foreground + "1F")
    .shadow_md()
    .children(
      tones.map((one) =>
        h_flex()
          .id(`${id}-tone-${one}`)
          .size(22)
          .items_center()
          .justify_center()
          .rounded(11)
          .when(one === tone, (el) => el.border_1().border_color(t.foreground + "66"))
          .tooltip(one)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => onTone?.(one, cx))
          .child(div().size(14).rounded(7).bg(noteTone(one, t).color)),
      ),
    )
    .child(barRule(t))
    .child(barButton(`${id}-duplicate`, { icon: "copy-plus", tooltip: "Duplicate  ⌘D", onClick: onDuplicate }, t))
    .child(
      h_flex()
        .id(`${id}-delete`)
        .size(26)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .when(hot, (el) => el.bg(t.blocked + "1F"))
        .tooltip("Delete")
        .on_hover((on, cx) => onDeleteHover?.(on, cx))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onDelete?.(cx))
        .child(icon("trash-2", { size: 14, color: hot ? t.blocked : t.muted })),
    );
}

export function canvasBar(id, { tool = "select", tools = NOTE_TOOLS, search = true, add = true, onSelect, onHand, onTool, onSearch, onAdd }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(44)
    .p(5)
    .gap(4)
    .items_center()
    .rounded(14)
    .bg(t.surface)
    .border_1()
    .border_color(t.foreground + "14")
    .shadow_lg()
    .child(barButton(`${id}-select`, { icon: "mouse-pointer-2", selected: tool === "select", tooltip: "Select  V", onClick: onSelect, size: 34, iconSize: 16 }, t))
    .child(barButton(`${id}-hand`, { icon: "hand", selected: tool === "hand", tooltip: "Hand  H", onClick: onHand, size: 34, iconSize: 16 }, t))
    .when(onTool != null, (el) => el.children(tools.map((one) => barButton(`${id}-${one.id}`, { icon: one.icon, selected: tool === one.id, tooltip: one.tooltip, onClick: (cx) => onTool(one.id, cx), size: 34, iconSize: 16 }, t))))
    .when(search, (el) => el.child(barButton(`${id}-search`, { icon: "search", tooltip: "Search  ⌘F", onClick: onSearch, size: 34, iconSize: 16 }, t)))
    .when(add, (el) => el.child(barRule(t, 20)).child(button(`${id}-add`, { label: "Add node", icon: "plus", variant: "primary", size: "lg", stop: true, onClick: onAdd }, t)));
}

export function zoomBar(id, { percent, minimap = false, locked = null, onOut, onIn, onPercent, onFit, onTidy, onMinimap, onLock }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .px(4)
    .gap(2)
    .items_center()
    .rounded(10)
    .bg(t.surface)
    .border_1()
    .border_color(t.foreground + "14")
    .child(barButton(`${id}-out`, { icon: "minus", tooltip: "Zoom out  ⌘-", onClick: onOut }, t))
    .child(
      h_flex()
        .id(`${id}-percent`)
        .w(46)
        .h(26)
        .items_center()
        .justify_center()
        .rounded(7)
        .hover((s) => s.bg(t.foreground + "0D"))
        .tooltip("Zoom to fit")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onPercent?.(cx))
        .text_size(TEXT.base)
        .text_color(t.foreground)
        .child(`${Math.round(percent)}%`),
    )
    .child(barButton(`${id}-in`, { icon: "plus", tooltip: "Zoom in  ⌘=", onClick: onIn }, t))
    .child(barRule(t))
    .child(barButton(`${id}-fit`, { icon: "maximize", tooltip: "Fit  ⇧1", onClick: onFit }, t))
    .when(onTidy != null, (el) => el.child(barButton(`${id}-tidy`, { icon: "network", tooltip: "Tidy up  ⇧T", onClick: onTidy }, t)))
    .child(barButton(`${id}-map`, { icon: "map", selected: minimap, tooltip: "Minimap", onClick: onMinimap }, t))
    .when(locked != null, (el) => el.child(barRule(t)).child(barButton(`${id}-lock`, { icon: locked ? "lock" : "lock-open", selected: locked, tooltip: locked ? "Unlock" : "Lock", onClick: onLock }, t)));
}

export function selectionToolbar(id, { count, grouped = false, aligning = false, hot = false, onGroup, onAlign, onDuplicate, onDelete, onDeleteHover }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .px(4)
    .gap(2)
    .items_center()
    .rounded(10)
    .bg(t.raised)
    .border_1()
    .border_color(t.foreground + "1F")
    .shadow_md()
    .child(div().px(8).text_size(TEXT.base).text_color(t.muted).child(`${count} selected`))
    .child(barRule(t))
    .child(barButton(`${id}-group`, { icon: grouped ? "ungroup" : "group", tooltip: grouped ? "Ungroup  ⇧⌘G" : "Group  ⌘G", onClick: onGroup }, t))
    .child(barButton(`${id}-align`, { icon: "align-horizontal-justify-start", selected: aligning, tooltip: "Align", onClick: onAlign }, t))
    .child(barButton(`${id}-duplicate`, { icon: "copy-plus", tooltip: "Duplicate  ⌘D", onClick: onDuplicate }, t))
    .child(barRule(t))
    .child(
      h_flex()
        .id(`${id}-delete`)
        .size(26)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .when(hot, (el) => el.bg(t.blocked + "1F"))
        .tooltip("Delete")
        .on_hover((on, cx) => onDeleteHover?.(on, cx))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onDelete?.(cx))
        .child(icon("trash-2", { size: 14, color: t.blocked })),
    );
}

export function groupBox(id, { title, w, h, selected = false, color = null, onTitleDown }, t, z = 1) {
  return div()
    .id(id)
    .w(w)
    .h(h)
    .rounded(14 * z)
    .bg(color ? color + "14" : t.foreground + "0A")
    .border_1()
    .border_color(selected ? t.accent + "66" : color ? color + "66" : t.foreground + "1A")
    .child(
      h_flex()
        .id(`${id}-title`)
        .absolute()
        .left(12 * z)
        .top(8 * z)
        .h(20 * z)
        .gap(6 * z)
        .items_center()
        .cursor_grab()
        .on_mouse_down("left", (event, cx) => {
          cx.stop_propagation();
          onTitleDown?.(event, cx);
        })
        .child(icon("grip-vertical", { size: 12 * z, color: t.dim }))
        .child(typeof title === "string" ? div().text_size(TEXT.md * z).font_medium().text_color(t.muted).child(title) : title),
    );
}

const PRESET = { 1: "ansi1", 3: "ansi3", 4: "ansi2", 5: "ansi6", 6: "ansi5" };
const RGB = /^#[0-9a-fA-F]{6}/;

function mixColors(a, b) {
  if (!RGB.test(a ?? "") || !RGB.test(b ?? "")) return a;
  const parts = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  const [x, y] = [parts(a), parts(b)];
  return `#${x.map((one, index) => Math.round((one + y[index]) / 2).toString(16).padStart(2, "0")).join("")}`;
}

export function boardColor(color, t) {
  if (color == null) return null;
  const base = color === "2" ? mixColors(t.ansi1, t.ansi3) : PRESET[color] ? t[PRESET[color]] : RGB.test(color) ? color.slice(0, 7) : null;
  return base ? { color: base, fill: base + "1F", line: base + "99" } : null;
}

export const BOARD_COLORS = ["1", "2", "3", "4", "5", "6"];

export function boardCard(id, { body, color = null, w, h, selected = false, bare = false, center = false, shaped = false }, t, z = 1) {
  const look = boardColor(color, t);
  return v_flex()
    .id(id)
    .w(w)
    .h(h)
    .overflow_hidden()
    .when(center, (el) => el.items_center().justify_center().text_center())
    .p(12 * z)
    .text_size(TEXT.xl * z)
    .line_height(`${19 * z}px`)
    .text_color(t.foreground)
    .when(!bare && !shaped, (el) =>
      el
        .rounded(8 * z)
        .bg(look ? look.fill : t.surface)
        .border_1()
        .border_color(selected ? t.accent : look ? look.line : t.foreground + "1F")
        .when(selected, (box) => box.border_2()),
    )
    .when(bare && selected, (el) => el.rounded(4 * z).border_1().border_color(t.accent))
    .child(body);
}

export function shapeLook(color, selected, t) {
  const look = boardColor(color, t);
  return { fill: look ? look.fill : t.surface, stroke: selected ? t.accent : look ? look.line : t.foreground + "33", width: selected ? 2 : 1 };
}

function boardTile(id, { glyph, title, detail, color = null, w, h, selected = false }, t, z) {
  const look = boardColor(color, t);
  return h_flex()
    .id(id)
    .w(w)
    .h(h)
    .px(12 * z)
    .gap(10 * z)
    .items_center()
    .overflow_hidden()
    .rounded(8 * z)
    .bg(look ? look.fill : t.surface)
    .border_1()
    .border_color(selected ? t.accent : look ? look.line : t.foreground + "1F")
    .when(selected, (el) => el.border_2())
    .child(h_flex().size(28 * z).flex_none().items_center().justify_center().rounded(7 * z).bg(t.foreground + "0D").child(glyph))
    .child(
      v_flex()
        .min_w(0)
        .flex_1()
        .gap(2 * z)
        .child(div().min_w(0).truncate().text_size(TEXT.xl * z).font_medium().text_color(t.foreground).child(title))
        .when(Boolean(detail), (el) => el.child(div().min_w(0).truncate().text_size(TEXT.sm * z).text_color(t.muted).child(detail))),
    );
}

export function fileCard(id, { name, folder = "", picture = null, color = null, w, h, selected = false, missing = false }, t, z = 1) {
  const glyph = picture ? image(picture).size(18 * z) : icon("file", { size: 16 * z, color: t.muted });
  return boardTile(id, { glyph, title: name, detail: missing ? "Not found" : folder, color, w, h, selected }, t, z);
}

export function imageCard(id, { picture, color = null, w, h, selected = false }, t, z = 1) {
  const look = boardColor(color, t);
  return div()
    .id(id)
    .w(w)
    .h(h)
    .overflow_hidden()
    .rounded(8 * z)
    .bg(look ? look.fill : t.surface)
    .border_1()
    .border_color(selected ? t.accent : look ? look.line : t.foreground + "1F")
    .when(selected, (el) => el.border_2())
    .child(image(picture).size_full());
}

export function linkCard(id, { host, rest = "", color = null, w, h, selected = false }, t, z = 1) {
  return boardTile(id, { glyph: icon("link", { size: 15 * z, color: t.muted }), title: host, detail: rest, color, w, h, selected }, t, z);
}

export function edgeLabel(id, { text, selected = false }, t, z = 1) {
  return div()
    .id(id)
    .flex_none()
    .px(6 * z)
    .py(2 * z)
    .rounded(5 * z)
    .bg(t.surface)
    .border_1()
    .border_color(selected ? t.accent : t.foreground + "1F")
    .text_size(TEXT.md * z)
    .text_color(selected ? t.foreground : t.muted)
    .child(text);
}

export function boardToolbar(id, { color = null, shape = null, hot = false, onColor, onShape, onDuplicate, onDelete, onDeleteHover }, t) {
  const swatch = (value) => {
    const look = boardColor(value, t);
    return h_flex()
      .id(`${id}-color-${value ?? "none"}`)
      .size(22)
      .items_center()
      .justify_center()
      .rounded(11)
      .when(value === color, (el) => el.border_1().border_color(t.foreground + "66"))
      .tooltip(value == null ? "No color" : `Color ${value}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => onColor?.(value, cx))
      .child(look ? div().size(14).rounded(7).bg(look.color) : div().size(14).rounded(7).border_1().border_color(t.muted));
  };
  const shapes = [
    { id: "rectangle", icon: "square", tooltip: "Rectangle" },
    { id: "circle", icon: "circle", tooltip: "Ellipse" },
    { id: "diamond", icon: "diamond", tooltip: "Diamond" },
  ];
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .px(6)
    .gap(4)
    .items_center()
    .rounded(10)
    .bg(t.raised)
    .border_1()
    .border_color(t.foreground + "1F")
    .shadow_md()
    .children([null, ...BOARD_COLORS].map(swatch))
    .when(shape != null, (el) => el.child(barRule(t)).children(shapes.map((one) => barButton(`${id}-shape-${one.id}`, { icon: one.icon, selected: shape === one.id, tooltip: one.tooltip, onClick: (cx) => onShape?.(one.id, cx) }, t))))
    .child(barRule(t))
    .when(onDuplicate != null, (el) => el.child(barButton(`${id}-duplicate`, { icon: "copy-plus", tooltip: "Duplicate  ⌘D", onClick: onDuplicate }, t)))
    .child(
      h_flex()
        .id(`${id}-delete`)
        .size(26)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .when(hot, (el) => el.bg(t.blocked + "1F"))
        .tooltip("Delete  ⌫")
        .on_hover((on, cx) => onDeleteHover?.(on, cx))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => onDelete?.(cx))
        .child(icon("trash-2", { size: 14, color: hot ? t.blocked : t.muted })),
    );
}

export function cornerHandle(id, { onMouseDown }, t) {
  return div()
    .id(id)
    .size(10)
    .rounded(3)
    .bg(t.raised)
    .border_1()
    .border_color(t.accent)
    .on_mouse_down("left", (event, cx) => {
      cx.stop_propagation();
      onMouseDown?.(event, cx);
    });
}

export function lockNotice(id, { onUnlock }, t) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(34)
    .gap(8)
    .pl(10)
    .pr(4)
    .items_center()
    .rounded(8)
    .bg(t.raised)
    .border_1()
    .border_color(t.accent + "66")
    .child(icon("lock", { size: 12, color: t.accent }))
    .child(div().text_size(TEXT.base).text_color(t.foreground).child("Locked: nothing moves or changes"))
    .child(button(`${id}-unlock`, { label: "Unlock", variant: "ghost", size: "sm", stop: true, onClick: onUnlock }, t));
}

const MINIMAP = { width: 200, height: 128 };

export function minimap(id, { blocks = [], view = null, onClick }, t) {
  return div()
    .id(id)
    .relative()
    .w(MINIMAP.width)
    .h(MINIMAP.height)
    .flex_none()
    .rounded(10)
    .bg(t.surface)
    .border_1()
    .border_color(t.foreground + "14")
    .overflow_hidden()
    .on_mouse_down("left", (event, cx) => {
      cx.stop_propagation();
      onClick?.(event, cx);
    })
    .children(blocks.map((block, index) => div().id(`${id}-node-${index}`).absolute().left(block.x).top(block.y).w(Math.max(block.w, 3)).h(Math.max(block.h, 3)).rounded(2).bg(block.color)))
    .when(view != null, (el) => el.child(div().absolute().left(view.x).top(view.y).w(Math.max(view.w, 4)).h(Math.max(view.h, 4)).rounded(3).border_1().border_color(t.accent)));
}

const RUN_TONE = { running: ["working", "Running"], waiting: ["blocked", "Needs you"], failed: ["blocked", "Failed"], done: ["done", "Done"], stopped: ["neutral", "Stopped"], interrupted: ["neutral", "Interrupted"], starting: ["working", "Starting"] };

export function runPill(id, { status, number, at = null, action = null, actions = null, onAt }, t) {
  const [tone, label] = RUN_TONE[status] ?? ["neutral", status];
  const list = (actions ?? (action ? [action] : [])).filter(Boolean);
  return h_flex()
    .id(id)
    .flex_none()
    .h(30)
    .pl(8)
    .pr(4)
    .gap(8)
    .items_center()
    .rounded(15)
    .bg(t.surface)
    .border_1()
    .border_color(t.foreground + "14")
    .child(chip(label, { tone, dot: true }, t))
    .child(div().flex_none().text_size(TEXT.base).text_color(t.muted).child(`#${number}`))
    .when(at != null, (el) =>
      el.child(
        div()
          .id(`${id}-at`)
          .min_w(0)
          .truncate()
          .text_size(TEXT.base)
          .text_color(t.foreground)
          .when(onAt != null, (row) => row.hover((s) => s.text_color(t.accent)).on_click((_e, cx) => onAt(cx)))
          .child(at),
      ),
    )
    .children(list.map((one, index) => button(index === 0 ? `${id}-action` : `${id}-action-${one.key ?? index}`, { label: one.label, icon: one.icon, variant: one.variant ?? "ghost", size: "sm", loading: one.loading, stop: true, onClick: one.onClick }, t)));
}

export function menuHead(text, { icon: iconName = null } = {}, t) {
  return h_flex()
    .h(22)
    .px(8)
    .gap(6)
    .flex_none()
    .items_center()
    .when(iconName != null, (el) => el.child(icon(iconName, { size: ICON_SIZE.sm, color: t.unknown })))
    .child(div().min_w(0).truncate().text_size(TEXT.xs).font_medium().text_color(t.unknown).child(String(text).toUpperCase()));
}

export function addNodeMenu(id, { search = null, groups = [] }, t) {
  return popover(v_flex().id(id).w(260).p(6).gap(4), t)
    .when(search != null, (el) => el.child(input(search, t, { kind: "search", height: 30 })))
    .children(
      groups
        .filter((group) => group.items.length)
        .map((group) =>
          v_flex()
            .pt(4)
            .gap(2)
            .child(div().px(8).h(18).child(heading(group.label, t)))
            .children(group.items.map((item) => menuItem(`${id}-${item.id}`, { icon: item.icon, label: item.label, detail: item.note, selected: item.selected, onClick: item.onClick }, t))),
        ),
    );
}

export function trustNotice(id, { title, note, lines = [], font = null }, t) {
  return v_flex()
    .id(id)
    .gap(8)
    .p(12)
    .rounded(10)
    .bg(t.accent + "0F")
    .border_1()
    .border_color(t.accent + "59")
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(icon("circle-alert", { size: 14, color: t.accent }))
        .child(div().text_size(TEXT.xl).font_semibold().text_color(t.foreground).child(title)),
    )
    .child(div().text_size(TEXT.base).text_color(t.muted).child(note))
    .child(
      v_flex()
        .p(8)
        .gap(2)
        .rounded(7)
        .bg(t.background)
        .border_1()
        .border_color(t.foreground + "14")
        .children(lines.map((line) => div().text_size(TEXT.md).when(font != null, (el) => el.font_family(font)).text_color(t.foreground).child(line))),
    );
}

export function runWorktree(id, { label, branch, font = null }, t) {
  return h_flex()
    .id(id)
    .h(28)
    .px(10)
    .gap(8)
    .items_center()
    .rounded(8)
    .bg(t.foreground + "08")
    .border_1()
    .border_color(t.foreground + "14")
    .child(icon("git-branch", { size: 13, color: t.muted }))
    .child(div().flex_none().text_size(TEXT.base).text_color(t.muted).child(label))
    .child(div().min_w(0).truncate().text_size(TEXT.base).when(font != null, (el) => el.font_family(font)).text_color(t.foreground).child(branch));
}

const DIFF_MARK = { "+": "ansi2", "-": "ansi1" };

export const diffMetrics = (size) => ({ size, row: Math.ceil(size * 1.6), column: size * 0.62, head: Math.max(CONTROL.row, Math.ceil(size * 1.6) + 6) });

export function diffLine(cells, { size, row, gutter }, t) {
  const syntax = codeSyntax(t);
  const piece = ({ text, tone, changed }, tint) => {
    const el = div().flex_none();
    if (tone) el.text_color(syntax[tone] ?? t.foreground);
    if (changed) el.bg(t[tint] + "40");
    return el.child(text);
  };
  const cell = ({ mark = " ", numbers, lines, empty = false, selected = false }) => {
    const tint = DIFF_MARK[mark];
    return h_flex()
      .flex_1()
      .min_w(0)
      .h_full()
      .items_start()
      .overflow_hidden()
      .when(empty, (el) => el.bg(t.foreground + "08"))
      .when(!empty && selected, (el) => el.bg(t.accent + "2E"))
      .when(!empty && !selected && tint != null, (el) => el.bg(t[tint] + "18"))
      .children(empty ? [] : numbers.map((number) => div().w(gutter).flex_none().pr(6).text_right().whitespace_nowrap().text_color(selected ? t.accent : t.dim).child(number == null ? "" : String(number))))
      .when(!empty, (el) => el.child(div().w(12).flex_none().text_color(tint ? t[tint] : t.dim).child(mark === "-" ? "−" : mark)))
      .when(!empty, (el) => el.child(v_flex().flex_1().min_w(0).children(lines.map((pieces) => h_flex().h(row).flex_none().whitespace_nowrap().children(pieces.map((part) => piece(part, tint)))))));
  };
  const tall = Math.max(1, ...cells.map((one) => (one.empty ? 1 : one.lines.length)));
  return h_flex().w_full().h(tall * row).flex_none().gap(cells.length > 1 ? 1 : 0).text_size(size).line_height(`${row}px`).text_color(t.foreground).children(cells.map(cell));
}

const CHECKS_LOOK = {
  passed: { icon: "circle-check", tone: "done" },
  running: { icon: "loader-circle", tone: "working", spin: true },
  failing: { icon: "circle-x", tone: "blocked" },
  none: { icon: "circle", tone: "dim" },
  problem: { icon: "circle-alert", tone: "dim" },
};

export function checkStrip(id, { number = null, state = "none", label, open = null, onToggle, onOpenPage }, t) {
  const look = CHECKS_LOOK[state] ?? CHECKS_LOOK.none;
  const glyph = icon(look.icon, { size: ICON_SIZE.md, color: t[look.tone] });
  return h_flex()
    .id(id)
    .w_full()
    .h(32)
    .flex_none()
    .pl(12)
    .pr(8)
    .gap(8)
    .items_center()
    .text_size(TEXT.base)
    .when(open != null, (el) => el.cursor_pointer().hover((s) => s.bg(t.foreground + "08")).on_click((_e, cx) => onToggle?.(cx)))
    .child(look.spin ? glyph.spin(900) : glyph)
    .child(div().flex_1().min_w(0).truncate().text_color(state === "failing" ? t.foreground : t.muted).child(label))
    .when(number != null, (el) =>
      el.child(
        div()
          .id(`${id}-number`)
          .flex_none()
          .text_color(t.muted)
          .hover((s) => s.text_color(t.foreground))
          .tooltip("Open the pull request on GitHub")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            onOpenPage?.(cx);
          })
          .child(`#${number}`),
      ),
    )
    .when(open != null, (el) => el.child(icon(open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm, color: t.dim })));
}

export function failedCheckRow(id, { name, step = null, open = null, loading = false, note = null, lines = [], font, onToggle, onOpenPage }, t) {
  const glyph = open == null ? null : icon(loading ? "loader-circle" : open ? "chevron-down" : "chevron-right", { size: ICON_SIZE.sm, color: t.dim });
  return v_flex()
    .id(id)
    .w_full()
    .flex_none()
    .child(
      h_flex()
        .id(`${id}-head`)
        .w_full()
        .h(28)
        .flex_none()
        .pl(14)
        .pr(6)
        .gap(6)
        .items_center()
        .text_size(TEXT.base)
        .when(open != null, (el) => el.cursor_pointer().hover((s) => s.bg(t.foreground + "08")).on_click((_e, cx) => onToggle?.(cx)))
        .child(div().w(ICON_SIZE.sm).flex_none().when(glyph != null, (el) => el.child(loading ? glyph.spin(900) : glyph)))
        .child(div().min_w(0).truncate().text_color(t.foreground).child(name))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(step ?? ""))
        .when(onOpenPage != null, (el) => el.child(iconButton(`${id}-page`, { icon: "arrow-up-right", size: "sm", tooltip: "Open it in the browser", stop: true, onClick: onOpenPage }, t))),
    )
    .when(open === true && note != null, (el) => el.child(div().flex_none().pl(34).pr(12).pb(6).text_size(TEXT.md).text_color(t.dim).child(note)))
    .when(open === true && lines.length > 0, (el) =>
      el.child(
        v_flex()
          .flex_none()
          .ml(34)
          .mr(12)
          .mb(8)
          .px(8)
          .py(6)
          .rounded(8)
          .bg(t.raised)
          .when(font != null, (box) => box.font_family(font))
          .text_size(TEXT.sm)
          .text_color(t.muted)
          .children(lines.map((line) => div().w_full().line_height("16px").when(line.startsWith("Error: "), (row) => row.text_color(t.blocked)).child(line || " "))),
      ),
    );
}

export const HUNK_ACTION = 120;

export function hunkHead({ range, note = "", action = null, current = false }, { head }, t) {
  return h_flex()
    .w_full()
    .h(head)
    .flex_none()
    .pl(10)
    .pr(6)
    .gap(8)
    .items_center()
    .bg(current ? t.accent + "1F" : t.foreground + "0A")
    .text_size(TEXT.md)
    .child(div().flex_none().text_color(current ? t.accent : t.muted).child(range))
    .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(note))
    .when(action != null, (el) =>
      el.child(h_flex().w(HUNK_ACTION - 12).h(CONTROL.small).flex_none().items_center().justify_center().rounded(6).cursor_pointer().bg(t.foreground + "0D").border_1().border_color(t.foreground + "14").text_color(t.foreground).hover((s) => s.bg(t.foreground + "17")).child(action)),
    );
}

export function hunkGap({ count }, { head }, t) {
  return h_flex()
    .w_full()
    .h(head)
    .flex_none()
    .gap(6)
    .items_center()
    .justify_center()
    .cursor_pointer()
    .text_size(TEXT.md)
    .text_color(t.dim)
    .hover((s) => s.bg(t.foreground + ROW_HOVER).text_color(t.foreground))
    .child(icon("chevrons-down-up", { size: ICON_SIZE.sm }))
    .child(`${count} unchanged ${count === 1 ? "line" : "lines"}`);
}

const NOTE = { gap: 6, head: 28, line: 18, foot: 8, side: 10 };
const NOTE_LABEL = { outdated: "Outdated", sent: "Sent" };

export const NOTE_DELETE = 40;
export const noteHeight = (lines) => NOTE.gap * 2 + NOTE.head + lines * NOTE.line + NOTE.foot;
export const noteColumns = (width) => Math.max(12, Math.floor((width - NOTE.side * 4 - 2) / (TEXT.base * 0.62)));

export function noteCard({ place, state = "open", lines }, t) {
  const label = NOTE_LABEL[state];
  return h_flex()
    .w_full()
    .h(noteHeight(lines.length))
    .flex_none()
    .px(NOTE.side)
    .py(NOTE.gap)
    .child(
      v_flex()
        .size_full()
        .min_w(0)
        .overflow_hidden()
        .rounded(8)
        .bg(t.raised)
        .border_1()
        .border_color(state === "outdated" ? t.working + "66" : t.accent + "55")
        .cursor_pointer()
        .when(state === "sent", (el) => el.opacity(0.5))
        .hover((s) => s.border_color(t.accent))
        .child(
          h_flex()
            .h(NOTE.head - 1)
            .flex_none()
            .pl(NOTE.side)
            .pr(8)
            .gap(6)
            .items_center()
            .text_size(TEXT.md)
            .child(icon("message-square", { size: ICON_SIZE.sm, color: t.accent }))
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(place))
            .when(label != null, (el) => el.child(chip(label, { size: "xs", tone: state === "outdated" ? "working" : "neutral" }, t)))
            .child(div().size(CONTROL.tiny).flex_none().flex().items_center().justify_center().rounded(RADIUS.control).text_color(t.dim).hover((s) => s.bg(t.foreground + "14").text_color(t.blocked)).child(icon("trash-2", { size: ICON_SIZE.sm }))),
        )
        .child(v_flex().px(NOTE.side).text_size(TEXT.base).text_color(t.foreground).children(lines.map((line) => div().h(NOTE.line).flex_none().whitespace_nowrap().line_height(`${NOTE.line}px`).child(line)))),
    );
}
