import { View, div } from "gpui-kit";
import { h_flex, InputState, v_flex } from "gpui-base";
import { theme } from "herdr";
import { ICONS, TEXT, addNodeMenu, boardCard, boardToolbar, cornerHandle, edgeLabel, fileCard, imageCard, linkCard, agentAvatar, agentRow, folderBand, railTile, spaceRow, worktreeRow, divider, popover, trustNotice, runWorktree, menuHead, agentPicker, avatar, branchRow, nodeCheck, nodeHead, nodeSegment, nodeToggle, spacePicker, triggerLine, button, confirmButton, canvasBar, edgeBadge, groupBox, lockNotice, noteToolbar, selectionToolbar, stickyNote, edgeLook, minimap, nodeButton, nodeField, nodeResult, nodeShell, nodeToolbar, port, refMenu, refusal, runPill, templateChip, zoomBar, cardHeader, cardLink, checkRow, chip, columnHead, detailLine, emptyState, flightRow, heading, historyStrip, icon, iconButton, iconPath, input, laneRow, lastClick, link, logLine, menuItem, meta, needRow, nextStep, paneBody, paneFilter, paneHeader, panePlace, paneTile, pill, prRow, profile, programIcon, releaseCard, segment, segmentGroup, sheet, sheetBar, spaceCard, statCard, stepCard, stepNode, statusChip, statusDot, tag, taskCard, zoomChip, sectionHead, groupHead, machineHead, commandRow, codeBlock, CODE_BLOCK, noticeBar, chipButton, confirmCard, commentRow, spaceMark, swatch, answerButtons, keyHint, taskRow, timelineStep, viewCard, viewTile, diffLine, diffMetrics, hunkGap, hunkHead, noteCard, checkStrip, failedCheckRow, usageRow, limitRow } from "../../kit/kit.js";

const STATUSES = ["working", "blocked", "done", "idle", "unknown"];
const STEPS = ["done", "current", "bad", "todo"];
const VARIANTS = ["primary", "secondary", "tinted", "ghost", "danger"];
const SIZES = ["sm", "md", "lg"];

function section(id, title, t) {
  return v_flex().id(`kit-${id}`).gap(8).w_full().child(heading(title, t));
}

function row() {
  return h_flex().gap(8).items_center().flex_wrap();
}

export default class Kit extends View {
  init() {
    this.field = InputState.new({ placeholder: "Filter files…" });
    this.quiet = InputState.new({ value: "Typed text" });
    this.start = InputState.new({ placeholder: "CUP-1234 or what you'll work on" });
    this.nodeSearch = InputState.new({ placeholder: "Search nodes" });
  }

  canvasParts(t, noop) {
    const task = "Implement {{input.task}}. Keep the change small and run the tests before you answer.";
    const field = (text, options = {}) => nodeField(text, t, options);
    const picker = (id) => agentPicker(id, { name: "Claude", model: "opus", onClick: noop }, t);
    const agent = (state, extra = {}) =>
      nodeShell(`kit-node-${state}`, { kind: "agent", name: "implement", state, body: [field(task), picker(`kit-picker-${state}`)], actions: nodeButton(`kit-node-run-${state}`, { label: "Run step", icon: "play", onClick: noop }, t), ...extra }, t);
    const nodes = row()
      .gap(24)
      .items_start()
      .child(agent("idle"))
      .child(agent("selected"))
      .child(agent("running", { meta: "0:42", result: nodeResult({ text: "Reading src/auth/login.ts", color: t.working }, t), actions: nodeButton("kit-node-stop", { label: "Stop", icon: "square", onClick: noop }, t) }))
      .child(agent("done", { meta: "3:18", result: nodeResult({ head: "ANSWER", fields: { blocking: 0, summary: "Nothing blocking." } }, t) }))
      .child(agent("image", { state: "done", meta: "0:52", result: nodeResult({ image: { path: iconPath("image"), name: "login.png", openId: "kit-image-open", onOpen: noop }, font: "JetBrains Mono" }, t) }))
      .child(agent("file", { state: "done", meta: "0:10", result: nodeResult({ file: { name: "notes/plan.md", openId: "kit-file-open", onOpen: noop }, font: "JetBrains Mono" }, t) }))
      .child(agent("failed", { meta: "1:05", result: nodeResult({ text: "No answer in implement-1.md after a second request.", color: t.blocked }, t), actions: nodeButton("kit-node-retry", { label: "Retry", icon: "rotate-cw", onClick: noop }, t) }))
      .child(
        agent("history", {
          meta: "3:18",
          state: "selected",
          result: v_flex()
            .w_full()
            .gap(8)
            .child(nodeResult({ head: "RESULT · RUN #12 · 2H AGO", text: "Changed the cookie check in the middleware.", back: { id: "kit-history-back", label: "Back to latest", onClick: noop } }, t))
            .child(historyStrip("kit-history", { dots: ["done", "done", "blocked", "done", "unknown", "done", "done", "done", "blocked", "done"].map((tone, index) => ({ tone, shown: index === 7, tooltip: `Run #${index + 5}`, onClick: noop })), count: "8 of 10", font: "JetBrains Mono" }, t)),
          actions: [nodeButton("kit-history-use", { label: "Use these settings", icon: "history", onClick: noop }, t), nodeButton("kit-history-run", { label: "Run step", icon: "play", onClick: noop }, t)],
        }),
      )
      .child(nodeShell("kit-node-command", { kind: "run", name: "test", body: [field("bun test", { rows: 1, mono: "JetBrains Mono" }), nodeCheck("kit-node-allow", { label: "Goes on when it fails", checked: true, onClick: noop }, t)], actions: nodeButton("kit-node-run-command", { label: "Run step", icon: "play", onClick: noop }, t) }, t))
      .child(nodeShell("kit-node-condition", { kind: "condition", name: "clean", body: [field("{{review.blocking}} = 0", { rows: 1, mono: "JetBrains Mono" }), branchRow("kit-yes", { label: "Yes", taken: true }, t), branchRow("kit-no", { label: "No", taken: false }, t)] }, t))
      .child(
        nodeShell(
          "kit-node-approval",
          {
            kind: "approve",
            name: "ship",
            meta: "Needs you",
            state: "waiting",
            body: [div().text_size(TEXT.xl).font_medium().child("Open the PR?"), div().text_size(TEXT.base).text_color(t.muted).child("Two findings fixed. Nothing blocking left.")],
            actions: [nodeButton("kit-approve", { label: "Approve", icon: "check", variant: "primary", onClick: noop }, t), nodeButton("kit-reject", { label: "Reject", icon: "x", variant: "danger", onClick: noop }, t)],
          },
          t,
        ),
      )
      .child(nodeShell("kit-node-start", { kind: "start", name: "start", body: [field("Fix the login redirect", { rows: 1 })], actions: nodeButton("kit-node-run-workflow", { label: "Run workflow", icon: "play", variant: "primary", onClick: noop }, t) }, t))
      .child(nodeShell("kit-node-skipped", { kind: "agent", name: "fix", state: "skipped", body: [field("Fix what the review found: {{review.summary}}")] }, t));
    const mono = { rows: 1, mono: "JetBrains Mono" };
    const runs = spacePicker("kit-space", { name: "nuoh", face: avatar("nuoh", { fill: t.accent, letter: t.accent_foreground }, { size: 14, radius: 4, textSize: 8.5 }), onClick: noop }, t);
    const runNow = (id) => nodeButton(id, { label: "Run now", icon: "play", onClick: noop }, t);
    const runStep = (id) => nodeButton(id, { label: "Run step", icon: "play", onClick: noop }, t);
    const days = row().gap(4).children(["M", "T", "W", "T", "F", "S", "S"].map((day, index) => nodeToggle(`kit-day-${index}`, { label: day, on: index < 5, width: 28, onClick: noop }, t)));
    const entries = row()
      .gap(24)
      .items_start()
      .child(nodeShell("kit-node-schedule", { kind: "schedule", name: "every-morning", body: [nodeSegment("kit-every", { items: [{ id: "every", label: "Every" }, { id: "at", label: "At" }], on: "at", onPick: noop }, t), field("09:00", mono), days, triggerLine("kit-next", { icon: "calendar-clock", text: "Next run · Mon 09:00" }, t), runs], actions: runNow("kit-run-now") }, t))
      .child(nodeShell("kit-node-missed", { kind: "schedule", name: "every-half-hour", meta: "Missed 3", state: "missed", body: [field("30m", mono), triggerLine("kit-missed", { icon: "circle-alert", text: "Missed 3 runs while Herdr was closed", tone: "blocked" }, t)], actions: runNow("kit-run-missed") }, t))
      .child(nodeShell("kit-node-webhook", { kind: "webhook", name: "pr-review", body: [nodeHead("URL", t), field(row().w_full().gap(6).child(div().flex_1().min_w(0).truncate().child("127.0.0.1:7781/hook/pr-review/…")).child(iconButton("kit-copy", { icon: "copy", size: "xs", onClick: noop }, t)), mono), triggerLine("kit-listening", { icon: "radio", text: "Listening on this computer only" }, t)], actions: runNow("kit-run-webhook") }, t))
      .child(nodeShell("kit-node-event", { kind: "event", name: "after-claude", body: [nodeHead("WHEN AN AGENT", t), row().gap(6).child(nodeToggle("kit-on-done", { label: "Finishes", on: true, onClick: noop }, t)).child(nodeToggle("kit-on-blocked", { label: "Needs you", on: true, onClick: noop }, t)).child(nodeToggle("kit-on-idle", { label: "Goes idle", onClick: noop }, t)), agentPicker("kit-event-agent", { name: "Any agent", onClick: noop }, t)] }, t))
      .child(nodeShell("kit-node-file", { kind: "file", name: "new-invoice", body: [nodeHead("A NEW FILE IN", t), row().w_full().gap(6).child(div().flex_1().child(field("~/Downloads", mono))).child(nodeButton("kit-choose", { label: "Choose…", fill: false, onClick: noop }, t)), triggerLine("kit-waiting", { icon: "eye", text: "Waiting for a new file" }, t)] }, t))
      .child(nodeShell("kit-node-notify", { kind: "notify", name: "tell-me", state: "done", meta: "0:01", body: [field("Morning brief", { rows: 1 }), nodeSegment("kit-level", { items: ["info", "success", "warning", "error"].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })), on: "info", onPick: noop }, t)], result: nodeResult({ text: "Shown in Herdr at 09:02" }, t), actions: runStep("kit-run-notify") }, t))
      .child(nodeShell("kit-node-write", { kind: "write", name: "save-brief", body: [field("~/notes/brief-{{run.number}}.md", mono), nodeSegment("kit-mode", { items: [{ id: "replace", label: "Replace" }, { id: "append", label: "Append" }], on: "append", onPick: noop }, t)], actions: runStep("kit-run-write") }, t))
      .child(nodeShell("kit-node-comment", { kind: "comment", name: "comment", state: "done", meta: "0:02", body: [agentPicker("kit-target", { icon: "github", name: "GitHub", onClick: noop }, t), field("{{review.summary}}")], result: nodeResult({ text: "github.com/vjrjunior/nuoh/pull/42#issuecomment-2981", color: t.accent }, t), actions: runStep("kit-run-comment") }, t));
    const ports = v_flex()
      .gap(8)
      .children(
        ["text", "image", "file"].map((shape) =>
          row()
            .gap(16)
            .children(["idle", "connected", "target", "under", "dimmed", "refused"].map((state) => v_flex().gap(4).items_center().text_size(TEXT.xs).text_color(t.muted).child(port(shape === "text" ? `kit-port-${state}` : `kit-port-${shape}-${state}`, { state, shape }, t)).child(shape === "text" ? state : `${shape} · ${state}`))),
        ),
      );
    const edges = row()
      .gap(16)
      .children(["idle", "done", "running", "selected", "pulling", "refused", "faded"].map((state) => {
        const look = edgeLook(state, t);
        return v_flex().gap(4).items_center().text_size(TEXT.xs).text_color(t.muted).child(div().w(80).h(look.width).bg(look.color).when(look.dash != null, (el) => el.opacity(0.7))).child(state);
      }))
      .child(edgeBadge("kit-edge-badge", { label: "up to 3×", onClick: noop }, t))
      .child(edgeBadge("kit-edge-badge-selected", { label: "up to 3×", selected: true, onLess: noop, onMore: noop }, t))
      .child(refusal("A node cannot connect to itself", t));
    const bars = row()
      .gap(16)
      .items_start()
      .child(nodeToolbar("kit-toolbar", { answer: true, onAnswer: noop, onDuplicate: noop, onDelete: noop }, t))
      .child(nodeToolbar("kit-toolbar-hot", { hot: true, onDuplicate: noop, onDelete: noop }, t))
      .child(canvasBar("kit-canvas-bar", { tool: "select", onSelect: noop, onHand: noop, onTool: noop, onSearch: noop, onAdd: noop }, t))
      .child(noteToolbar("kit-note-toolbar", { tone: "done", onTone: noop, onDuplicate: noop, onDelete: noop }, t))
      .child(stickyNote("kit-sticky-note", { text: "Ask Codex: it catches what Claude misses.", w: 160, h: 104 }, t))
      .child(stickyNote("kit-sticky-note-done", { text: "Runs every weekday at 09:00.", tone: "done", w: 160, h: 104, selected: true }, t))
      .child(zoomBar("kit-zoom-bar", { percent: 100, minimap: true, locked: true, onOut: noop, onIn: noop, onPercent: noop, onFit: noop, onTidy: noop, onMinimap: noop, onLock: noop }, t))
      .child(selectionToolbar("kit-selection-toolbar", { count: 3, onGroup: noop, onAlign: noop, onDuplicate: noop, onDelete: noop }, t))
      .child(lockNotice("kit-lock-notice", { onUnlock: noop }, t))
      .child(
        row()
          .child(templateChip("kit-chip", { label: "input.task", font: "JetBrains Mono" }, t))
          .child(templateChip("kit-chip-selected", { label: "run.number", selected: true, font: "JetBrains Mono" }, t))
          .child(templateChip("kit-chip-broken", { label: "implemnt.output", problem: 'There is no step "implemnt"', font: "JetBrains Mono" }, t)),
      )
      .child(
        refMenu(
          "kit-ref-menu",
          {
            groups: [
              { label: "INPUTS", items: [{ ref: "input.task", hint: "Task" }] },
              { label: "STEPS BEFORE", items: [{ ref: "implement.output", hint: "agent" }, { ref: "test.exit", hint: "exit code" }] },
              { label: "RUN", items: [{ ref: "run.number", hint: "run" }] },
            ],
            font: "JetBrains Mono",
            onPick: noop,
          },
          t,
        ),
      )
      .child(div().relative().child(groupBox("kit-group-box", { title: "Review loop", w: 260, h: 120 }, t)))
      .child(div().relative().child(groupBox("kit-group-box-color", { title: "Login", w: 260, h: 120, color: t.ansi6 }, t)))
      .child(boardCard("kit-board-card", { body: "Checks the session token and refreshes it.", color: "4", w: 220, h: 104 }, t))
      .child(boardCard("kit-board-card-selected", { body: "Sessions", w: 160, h: 80, selected: true, center: true }, t))
      .child(boardCard("kit-board-text", { body: "Notes from the review", w: 200, h: 40, bare: true }, t))
      .child(fileCard("kit-file-card", { name: "README.md", folder: "docs", w: 260, h: 64 }, t))
      .child(imageCard("kit-image-card", { picture: iconPath("image"), w: 200, h: 120 }, t))
      .child(linkCard("kit-link-card", { host: "jsoncanvas.org", rest: "/spec/1.0/", color: "6", w: 260, h: 64 }, t))
      .child(edgeLabel("kit-edge-label", { text: "calls" }, t))
      .child(boardToolbar("kit-board-toolbar", { color: "4", shape: "circle", onColor: noop, onShape: noop, onDuplicate: noop, onDelete: noop }, t))
      .child(cornerHandle("kit-corner-handle", { onMouseDown: noop }, t))
      .child(
        minimap(
          "kit-minimap",
          {
            blocks: [
              { x: 14, y: 52, w: 26, h: 12, color: t.muted + "66" },
              { x: 52, y: 46, w: 26, h: 12, color: t.done + "99" },
              { x: 90, y: 52, w: 26, h: 12, color: t.done + "99" },
              { x: 128, y: 46, w: 26, h: 12, color: t.working },
            ],
            view: { x: 40, y: 30, w: 110, h: 70 },
          },
          t,
        ),
      )
      .child(
        addNodeMenu(
          "kit-add-node",
          {
            search: this.nodeSearch,
            groups: [
              { label: "Steps", items: [{ id: "agent", icon: "bot", label: "Agent", note: "a task for an agent", selected: true, onClick: noop }, { id: "command", icon: "terminal", label: "Command", note: "runs in the folder", onClick: noop }] },
              { label: "Flow", items: [{ id: "condition", icon: "git-fork", label: "Condition", note: "yes or no", onClick: noop }, { id: "approval", icon: "flag", label: "Approval", note: "waits for you", onClick: noop }] },
            ],
          },
          t,
        ),
      );
    const pills = v_flex()
      .gap(8)
      .child(runPill("kit-run-running", { status: "running", number: 4, at: "review", action: { label: "Stop", icon: "circle-x", onClick: noop } }, t))
      .child(runPill("kit-run-waiting", { status: "waiting", number: 4, at: "Waiting at ship", action: { label: "Approve", icon: "check", variant: "primary", onClick: noop } }, t))
      .child(runPill("kit-run-failed", { status: "failed", number: 4, at: "at implement", action: { label: "Retry", icon: "rotate-cw", variant: "secondary", onClick: noop } }, t))
      .child(runPill("kit-run-done", { status: "done", number: 4, at: "in 6m 12s" }, t));
    return v_flex().gap(16).child(nodes).child(entries).child(ports).child(edges).child(bars).child(pills);
  }

  render() {
    const t = theme();
    const noop = () => {};
    const buttons = v_flex()
      .gap(8)
      .child(row().children(VARIANTS.map((variant) => button(`kit-b-${variant}`, { label: variant[0].toUpperCase() + variant.slice(1), icon: "play", variant, onClick: noop }, t))))
      .child(row().children(SIZES.map((size) => button(`kit-b-${size}`, { label: `Size ${size}`, icon: "plus", size, onClick: noop }, t))))
      .child(
        row()
          .child(button("kit-b-named", { label: "GitHub", icon: "github", onClick: noop }, t))
          .child(button("kit-b-pass", { label: "Passed", icon: "check", iconColor: t.done, size: "sm", onClick: noop }, t))
          .child(button("kit-b-fail", { label: "Failed…", icon: "x", iconColor: t.blocked, size: "sm", onClick: noop }, t))
          .child(button("kit-b-loading", { label: "Working…", variant: "primary", loading: true, onClick: noop }, t))
          .child(button("kit-b-disabled", { label: "Disabled", variant: "primary", disabled: true, onClick: noop }, t)),
      )
      .child(
        row()
          .child(confirmButton("kit-confirm", { label: "Stop", armedLabel: "Send SIGTERM", icon: "square", onArm: noop, onDisarm: noop, onConfirm: noop }, t))
          .child(confirmButton("kit-confirm-armed", { label: "Stop", armedLabel: "Send SIGTERM", icon: "square", armed: {}, onDisarm: noop, onConfirm: noop }, t))
          .child(confirmButton("kit-confirm-accent", { label: "Clean up merged", armedLabel: "Remove 2 worktrees", icon: "trash-2", tone: "accent", armed: {}, onDisarm: noop, onConfirm: noop }, t)),
      );
    const iconButtons = row()
      .child(iconButton("kit-ib-ghost", { icon: "settings", tooltip: "Ghost", onClick: noop }, t))
      .child(iconButton("kit-ib-sm", { icon: "arrow-left", tooltip: "Small", size: "sm", onClick: noop }, t))
      .child(iconButton("kit-ib-xs", { icon: "plus", tooltip: "Extra small", size: "xs", onClick: noop }, t))
      .child(iconButton("kit-ib-selected", { icon: "git-compare", tooltip: "Selected", selected: true, color: t.accent, onClick: noop }, t))
      .child(iconButton("kit-ib-bordered", { icon: "settings", tooltip: "Bordered", variant: "bordered", onClick: noop }, t));
    const segments = row().child(
      segmentGroup(
        "kit-seg-group",
        [
          segment("kit-seg-board", { icon: "square-kanban", label: "Board", selected: true, onClick: noop }, t),
          segment("kit-seg-list", { icon: "list", label: "List", onClick: noop }, t),
          segment("kit-seg-icon", { icon: "layers", tooltip: "Icon only", onClick: noop }, t),
        ],
        t,
      ),
    ).child(
      segmentGroup(
        "kit-seg-small",
        [segment("kit-seg-formatted", { label: "Formatted", size: "sm", selected: true, onClick: noop }, t), segment("kit-seg-source", { label: "Source", size: "sm", onClick: noop }, t)],
        t,
        { size: "sm" },
      ),
    );
    const code = (text) => div().font_family("JetBrains Mono").text_size(CODE_BLOCK.text).text_color(t.foreground).child(text);
    const diffLook = { ...diffMetrics(TEXT.base), gutter: 34 };
    const plain = (text) => [[{ text, tone: null, changed: false }]];
    const out = { mark: "-", lines: [[{ text: "const", tone: "keyword", changed: false }, { text: " limit = ", tone: null, changed: false }, { text: "10", tone: "number", changed: true }, { text: ";", tone: null, changed: false }]] };
    const come = { mark: "+", lines: [[{ text: "const", tone: "keyword", changed: false }, { text: " limit = ", tone: null, changed: false }, { text: "50", tone: "number", changed: true }, { text: ";", tone: null, changed: false }]] };
    const diffLines = v_flex()
      .gap(12)
      .font_family("JetBrains Mono")
      .child(
        v_flex()
          .w(420)
          .child(hunkGap({ count: 24 }, diffLook, t))
          .child(hunkHead({ range: "Line 25", note: "function load()", action: "Stage hunk", current: true }, diffLook, t))
          .child(diffLine([{ numbers: [25, 25], lines: plain("function load() {") }], diffLook, t))
          .child(diffLine([{ ...out, numbers: [26, null] }], diffLook, t))
          .child(diffLine([{ ...come, numbers: [null, 26], selected: true }], diffLook, t))
          .child(noteCard({ place: "Line 26", lines: ["Why 50? The API returns 20 at most."] }, t))
          .child(noteCard({ place: "Line 31", state: "sent", lines: ["Name it after what it loads."] }, t))
          .child(noteCard({ place: "Line 40", state: "outdated", lines: ["This line is gone."] }, t)),
      )
      .child(v_flex().w(640).child(diffLine([{ ...out, numbers: [26] }, { ...come, numbers: [26] }], diffLook, t)).child(diffLine([{ empty: true }, { mark: "+", numbers: [27], lines: plain("  return limit;") }], diffLook, t)));
    const pullChecks = v_flex()
      .w(380)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .child(checkStrip("kit-strip-passed", { number: 12, state: "passed", label: "Checks passed", onOpenPage: noop }, t))
      .child(checkStrip("kit-strip-running", { number: 12, state: "running", label: "3 of 8 checks running", onOpenPage: noop }, t))
      .child(checkStrip("kit-strip-none", { number: 12, state: "none", label: "No checks", onOpenPage: noop }, t))
      .child(checkStrip("kit-strip-problem", { state: "problem", label: "Sign in with gh auth login to see the checks" }, t))
      .child(checkStrip("kit-strip-failing", { number: 12, state: "failing", label: "2 checks failing", open: true, onToggle: noop, onOpenPage: noop }, t))
      .child(failedCheckRow("kit-failed-open", { name: "test", step: "Run bun test", open: true, lines: ["(fail) the list pages by 20", "Error: Process completed with exit code 1."], font: "JetBrains Mono", onToggle: noop, onOpenPage: noop }, t))
      .child(failedCheckRow("kit-failed-loading", { name: "lint", open: true, loading: true, note: "Reading the log…", onToggle: noop, onOpenPage: noop }, t))
      .child(failedCheckRow("kit-failed-link", { name: "deploy", onOpenPage: noop }, t));
    const codeBlocks = row()
      .items_start()
      .child(div().w(320).child(codeBlock("kit-code", { label: "sh", lines: 2, body: code("bun test\nbun run apply-layout"), onCopy: noop }, t)))
      .child(div().w(320).child(codeBlock("kit-code-copied", { label: "ts", lines: 1, body: code("const done = true;"), copied: true, marked: true, onCopy: noop }, t)));
    const noticeBars = v_flex()
      .w(560)
      .gap(8)
      .child(noticeBar("kit-notice-conflict", { text: "The file changed on disk while you edited it.", actions: [button("kit-notice-keep", { label: "Keep mine", size: "sm", onClick: noop }, t), button("kit-notice-take", { label: "Take the file's", size: "sm", onClick: noop }, t)] }, t))
      .child(noticeBar("kit-notice-error", { text: "Could not save plan.md: Permission denied", tone: "blocked" }, t));
    const tags = row()
      .child(tag("kit-tag-branch", { icon: "git-branch", label: "main" }, t))
      .child(tag("kit-tag-date", { icon: "calendar", label: "Wednesday, Nov 25" }, t))
      .child(tag("kit-tag-picker", { icon: "building-2", label: "A workspace", chevron: true, onClick: noop }, t))
      .child(tag("kit-tag-key", { label: "K", bordered: true }, t));
    const links = row()
      .child(link("kit-l-plain", { label: "A link", onClick: noop }, t))
      .child(link("kit-l-icon", { label: "Open", icon: "arrow-up-right", onClick: noop }, t));
    const chips = v_flex()
      .gap(8)
      .child(row().children(["blocked", "working", "done", "neutral"].map((tone) => chip(tone, { tone }, t))))
      .child(row().children(["blocked", "working", "done", "neutral"].map((tone) => chip(tone, { tone, size: "md" }, t))));
    const statusChips = row()
      .children(["blocked", "working", "done"].map((name) => statusChip(name, t)))
      .child(zoomChip("kit-zoom-chip", { count: 3, onClick: noop }, t));
    const pills = row()
      .child(pill("kit-pill-picker", { icon: "monitor", label: "This computer", chevron: true, onClick: noop }, t))
      .child(pill("kit-pill-status", { icon: "rotate-cw", label: "Read 2m ago", tooltip: "Read again", onClick: noop }, t))
      .child(pill("kit-pill-failed", { icon: "rotate-cw", label: "Failed", color: t.blocked, onClick: noop }, t))
      .child(pill("kit-pill-square", { icon: "settings", tooltip: "Settings", onClick: noop }, t));
    const ghost = (id, name) => iconButton(id, { icon: name, tooltip: name, onClick: noop }, t);
    const cardHeaders = v_flex()
      .w(300)
      .gap(8)
      .child(
        v_flex()
          .rounded(14)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .child(cardHeader("kit-ch-actions", { icon: "layers", label: "Spaces", count: 9 }, t).child(h_flex().items_center().child(ghost("kit-ch-folder", "folder-plus")).child(ghost("kit-ch-new", "plus")))),
      )
      .child(
        v_flex()
          .rounded(14)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .child(cardHeader("kit-ch-chip", { icon: "bot", label: "Agents", count: 4 }, t).child(h_flex().gap(4).items_center().child(statusChip("blocked", t, { label: "1 needs you" })).child(ghost("kit-ch-sort", "list-filter")))),
      );
    const paneHeaders = v_flex()
      .w(368)
      .gap(8)
      .child(
        v_flex()
          .h(150)
          .p(1)
          .rounded(14)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .child(
            paneHeader(
              "kit-ph-terminal",
              { icon: "terminal", title: "Workspace redesign", chip: statusChip("working", t), place: panePlace("/home/me/code/nuoh", "main", "/home/me"), actions: [ghost("kit-ph-split", "columns-2"), ghost("kit-ph-close", "x")] },
              t,
            ),
          )
          .child(paneBody(t).p(14).child(div().text_size(12.5).text_color(t.muted).child("$ bun test"))),
      )
      .child(
        v_flex()
          .h(170)
          .p(1)
          .rounded(14)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .child(paneHeader("kit-ph-panel", { icon: "git-graph", title: "Graph", place: panePlace("/home/me/code/nuoh", "main", "/home/me"), actions: [ghost("kit-ph-refresh", "refresh-cw"), ghost("kit-ph-panel-close", "x")] }, t))
          .child(
            paneFilter(
              "kit-ph-filter",
              [
                segmentGroup(
                  "kit-ph-scope",
                  [segment("kit-ph-all", { label: "All branches", selected: true, onClick: noop }, t), segment("kit-ph-current", { label: "Current", onClick: noop }, t)],
                  t,
                ),
              ],
              t,
            ),
          )
          .child(paneBody(t).p(6).child(div().px(8).text_size(13).text_color(t.foreground).child("Write plans and test panel runs in English"))),
      );
    const viewParts = v_flex()
      .gap(8)
      .child(row().gap(10).child(viewTile("layers", t)).child(paneTile(icon("command", { size: 14, color: t.muted }), t)))
      .child(viewCard("kit-view-card", t).w(300).child(cardHeader("kit-vc-head", { icon: "bot", label: "A view card", count: 2 }, t)));
    const lines = stepCard(t)
      .w(300)
      .child(detailLine("Deploy to Preview", { detail: "success", color: t.done, mark: "check" }, t))
      .child(detailLine("Tests", { detail: "running", color: t.working, mark: "dot" }, t))
      .child(detailLine("Typecheck", { detail: "failure", color: t.blocked, mark: "exclamation" }, t))
      .child(detailLine("meta.json", { detail: "missing", color: t.unknown, mark: "ring" }, t));
    const timeline = v_flex()
      .w(340)
      .child(timelineStep("kit-step-done", { name: "Build", node: "done", note: "3 done items", chevron: "right" }, t))
      .child(timelineStep("kit-step-current", { name: "Check", node: "current", current: true, note: "1 of 3 checks", body: stepCard(t).child(nextStep("kit-next-run", { label: "Run the next step", icon: "play", target: "the agent in this worktree", aside: link("kit-next-tab", { label: "New tab instead", onClick: noop }, t), onClick: noop }, t)) }, t))
      .child(timelineStep("kit-step-bad", { name: "Review", node: "bad", note: "2 checks failing" }, t))
      .child(timelineStep("kit-step-todo", { name: "Merge", note: "you merge on GitHub", last: true }, t));
    const checks = stepCard(t)
      .w(320)
      .child(checkRow("kit-check-passed", { code: "D01", steps: "Close a ticket", expected: "No email goes out", state: "passed" }, t))
      .child(
        checkRow(
          "kit-check-asking",
          {
            code: "D02",
            steps: "Reply to the closed ticket",
            expected: "It reopens quietly",
            state: "asking",
            actions: [button("kit-check-pass", { label: "Passed", icon: "check", iconColor: t.done, size: "sm", onClick: noop }, t), button("kit-check-fail", { label: "Failed…", icon: "x", iconColor: t.blocked, size: "sm", onClick: noop }, t)],
            open: link("kit-check-open", { label: "Open", icon: "arrow-up-right", onClick: noop }, t),
          },
          t,
        ),
      )
      .child(checkRow("kit-check-failed", { code: "D03", steps: "Run the digest", expected: "The ticket is left out", state: "failed", saw: "Saw: it is still listed" }, t))
      .child(checkRow("kit-check-pending", { code: "D04", steps: "Open the inbox", expected: "The count is right", state: "pending" }, t));
    const lanes = v_flex()
      .w(340)
      .child(laneRow("kit-lane-asks", { color: t.blocked, code: "T-12", title: "A task waiting on you", step: "Check", why: "the agent asks", dots: ["done", "current", "todo", "todo"], action: button("kit-lane-go", { label: "Go to task", icon: "terminal", size: "sm", onClick: noop }, t), onClick: noop }, t))
      .child(laneRow("kit-lane-running", { color: t.working, code: "T-13", title: "A task at work", step: "Ship", why: "running", dots: ["done", "done", "current", "todo"], last: true, onClick: noop }, t));
    const release = stepCard(t)
      .w(320)
      .child(
        v_flex()
          .p(4)
          .child(
            releaseCard(
              {
                heading: "Release 4.12 · #team",
                title: "Closed tickets stay quiet",
                items: "• Replying to a closed ticket reopens it quietly",
                shots: [],
                warning: { text: "Links still point to preview.", action: link("kit-release-regen", { label: "Regenerate", onClick: noop }, t) },
                copy: button("kit-release-copy", { label: "Copy message", icon: "copy", full: true, onClick: noop }, t),
              },
              t,
            ),
          ),
      );
    const empties = v_flex()
      .w(340)
      .rounded(10)
      .bg(t.background)
      .border_1()
      .border_color(t.border)
      .child(emptyState({ title: "Nothing here", detail: "Focus a terminal in a repo." }, t))
      .child(emptyState({ title: "Switched off", detail: "Nothing is read until it's on.", action: button("kit-empty-on", { label: "Turn on", onClick: noop }, t) }, t));
    const clicks = v_flex().w(340).child(lastClick("Sent to the agent", {}, t)).child(lastClick("Not sent: the agent is busy", { ok: false }, t));
    const face = (name) => avatar(name, { fill: t.accent, letter: t.accent_foreground }, { size: 24, radius: 7, textSize: 11 });
    const rows = viewCard("kit-rows", t)
      .w(760)
      .child(cardHeader("kit-rows-head", { icon: "bell", label: "Rows", count: 4 }, t).child(cardLink("kit-rows-link", { label: "Open", onClick: noop }, t)))
      .child(
        v_flex()
          .gap(2)
          .px(6)
          .pb(6)
          .child(needRow("kit-need", { avatar: face("nuoh"), title: "nuoh", chip: statusChip("blocked", t), note: "waiting for permission", time: "2m", action: button("kit-need-open", { label: "Open", icon: "terminal", onClick: noop }, t) }, t))
          .child(flightRow("kit-flight", { avatar: face("app"), title: "A task in flight", code: "T-12", branch: "feat/t-12", step: "Check", color: t.blocked, count: "2/6", segments: ["done", "current", "todo", "todo", "todo", "todo"], action: button("kit-flight-go", { label: "Go to the agent", icon: "terminal", iconColor: t.blocked, maxWidth: 210, onClick: noop }, t) }, t))
          .child(prRow("kit-pr", { avatar: face("menla"), title: "Onboarding copy pass", where: "menla #96 · feat/copy", checks: { icon: "circle-check", color: t.done, text: "Checks passed" }, review: { label: "Ready to merge", tone: "done" }, onClick: noop }, t))
          .child(taskRow("kit-task", { ring: t.working, title: "Export invoices as CSV", code: "T-13", meta: "Billing · To do", right: div().text_size(TEXT.base).text_color(t.working).child("Due today"), onClick: noop }, t)),
      );
    const agentFace = (name, fill) => agentAvatar({ name, look: { fill, letter: t.accent_foreground }, program: null }, t);
    const tree = t.ansi5;
    const sidebar = row()
      .gap(16)
      .items_start()
      .child(
        v_flex()
          .w(280)
          .gap(2)
          .child(sectionHead("kit-section-head", { label: "Needs you", count: 1, alert: true, onClick: noop }, t))
          .child(agentRow("kit-agent-row", { avatar: agentFace("nuoh", t.ansi1), name: "nuoh", chip: statusChip("blocked", t), time: "2m", title: "Fix the login form" }, t))
          .child(sectionHead("kit-section-idle", { label: "Idle", count: 4, open: false, onClick: noop }, t))
          .child(groupHead("kit-group-head", { name: "web-shop", look: { fill: t.ansi3, letter: t.canvas }, count: 3, open: false, urgent: "blocked", onClick: noop }, t))
          .child(agentRow("kit-agent-row-selected", { avatar: agentFace("app", t.ansi4), name: "app", chip: statusChip("working", t), time: "now", title: "Workspace redesign", selected: true }, t)),
      )
      .child(
        v_flex()
          .w(268)
          .gap(2)
          .child(machineHead("kit-machine-local", { name: "This computer", local: true, onClick: noop }, t))
          .child(machineHead("kit-machine-login", { name: "vps", note: { text: "needs login", tone: "blocked" }, onClick: noop }, t))
          .child(commandRow("kit-command-row", { text: "hc machine login vps", onCopy: noop }, t))
          .child(machineHead("kit-machine-rebuilt", { name: "mini", note: { text: "rebuilt", tone: "unknown" }, connect: { label: "Connect", onClick: noop }, warn: { tooltip: "Agents stop when you disconnect.", onClick: noop }, onClick: noop }, t))
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(spaceMark("nuoh", { fill: tree, letter: t.accent_foreground }, { kind: "color" }))
              .child(spaceMark("nuoh", { fill: tree, letter: t.accent_foreground }, { kind: "letter" }))
              .child(spaceMark("🚀 launch", { fill: tree, letter: t.accent_foreground }, { kind: "letter" }))
              .child(swatch("kit-swatch", { fill: tree, onClick: noop }, t))
              .child(swatch("kit-swatch-on", { fill: tree, selected: true, onClick: noop }, t))
              .child(answerButtons("kit-answer", { onInterrupt: noop, onApprove: noop }, t))
              .child(keyHint({ keys: "hjkl", label: "move" }, t))
              .child(keyHint({ keys: "y", label: "copy", tone: "accent" }, t)),
          )
          .child(folderBand("kit-folder-band", { color: t.ansi5, name: "Clients", count: 2 }, t))
          .child(folderBand("kit-folder-band-alert", { color: t.ansi5, name: "Clients", alert: { text: "1 needs you", color: t.blocked }, folded: true }, t))
          .child(spaceRow("kit-space-row", { avatar: { name: "app", fill: tree, letter: t.accent_foreground }, name: "app", behind: 10, status: "working", chevron: iconButton("kit-space-row-fold", { icon: "chevron-down", size: "xs", color: t.dim, onClick: noop }, t), rail: tree }, t))
          .child(worktreeRow("kit-worktree-open", { name: "feat/open", node: "open", color: tree, above: true, mark: { label: "local", tone: "neutral", tooltip: "Not pushed anywhere: only on this computer" } }, t))
          .child(worktreeRow("kit-worktree-active", { name: "feat/active", node: "active", color: tree, status: "working", lane: { text: "Task", why: "next: review" } }, t))
          .child(worktreeRow("kit-worktree-closed", { name: "feat/closed", node: "closed", color: tree, last: true, mark: { label: "merged", tone: "done", tooltip: "Merged into origin/main" } }, t)),
      )
      .child(
        v_flex()
          .gap(6)
          .child(railTile("kit-rail-tile", { icon: "terminal", tooltip: "Workspace", badge: t.blocked, onClick: noop }, t))
          .child(railTile("kit-rail-tile-selected", { icon: "layers", tooltip: "Selected", selected: true, onClick: noop }, t)),
      );
    const usage = v_flex()
      .w(276)
      .gap(6)
      .child(usageRow("kit-usage", { icon: "icons/claude.svg", value: "8%", percent: 8, left: "4d", tooltip: "Claude", onClick: noop }, t))
      .child(usageRow("kit-usage-working", { icon: "icons/codex.svg", value: "78%", percent: 78, tone: "working", left: "2h", onClick: noop }, t))
      .child(usageRow("kit-usage-old", { icon: "icons/codex.svg", value: "31%", percent: 31, left: "3h", old: true, onClick: noop }, t))
      .child(usageRow("kit-usage-narrow", { icon: "icons/claude.svg", value: "92%", percent: 92, tone: "blocked", narrow: true, onClick: noop }, t))
      .child(limitRow("kit-limit", { label: "Week", value: "8%", percent: 8, mark: 36, note: "renews in 4d 10h" }, t))
      .child(limitRow("kit-limit-blocked", { label: "5 hours", value: "92%", percent: 92, tone: "blocked", mark: 60, note: "renews in 2h" }, t));
    const stats = row().child(statCard("kit-stat", { icon: "bot", label: "Agents", value: 4, legend: [{ text: "1 needs you", color: t.blocked }, { text: "2 working", color: t.working }], onClick: noop }, t).w(300).h(112));
    const logs = v_flex().w(440).gap(4).child(logLine("kit-log-1", { time: "14:12", who: "nuoh", what: "needs you", color: t.blocked, note: "waiting for permission" }, t)).child(logLine("kit-log-2", { time: "14:05", who: "app", what: "merged", color: t.done, note: "#412" }, t));
    const board = h_flex()
      .gap(8)
      .items_start()
      .child(
        viewCard("kit-column", t, { lit: true })
          .w(268)
          .child(columnHead({ color: t.working, label: "In progress", count: 1 }, t))
          .child(
            v_flex()
              .px(6)
              .pb(6)
              .child(
                taskCard(
                  "kit-card",
                  {
                    code: "T-14",
                    top: [chip("Subtask", { size: "xs" }, t), div().flex_1(), meta({ icon: "flag", iconColor: t.working, text: "High", color: t.working }, t), iconButton("kit-card-start", { icon: "play", tooltip: "Start", size: "sm", color: t.dim, onClick: noop }, t)],
                    title: "Winter break calendar",
                    meta: [meta({ icon: "folder", iconColor: t.ansi4, text: "School" }, t), meta({ icon: "calendar", text: "Today", color: t.working }, t)],
                    onClick: noop,
                  },
                  t,
                ),
              ),
          ),
      )
      .child(
        sheet("kit-sheet", t)
          .w(360)
          .child(sheetBar([iconButton("kit-sheet-close", { icon: "x", tooltip: "Close", onClick: noop }, t), div().flex_1().text_size(TEXT.xl).font_semibold().text_color(t.accent).child("T-14"), button("kit-sheet-start", { label: "Start", icon: "play", variant: "primary", size: "lg", onClick: noop }, t)]))
          .child(
            v_flex()
              .p(20)
              .gap(14)
              .child(row().child(chipButton("kit-chip-button", { text: "In progress", tone: "working", tooltip: "Move to another status", onClick: noop }, t)).child(chip("High", { size: "md", icon: "flag", iconColor: t.working }, t)))
              .child(confirmCard("kit-confirm-card", { title: "Move T-14 from In progress to Review?", note: "The tracker may notify the people on this task.", actions: [button("kit-confirm-card-cancel", { label: "Cancel", size: "sm", onClick: noop }, t), button("kit-confirm-card-move", { label: "Move", variant: "primary", size: "sm", onClick: noop }, t)] }, t))
              .child(spaceCard("kit-space", { avatar: avatar("app", { fill: t.ansi4, letter: t.accent_foreground }, { size: 28, radius: 8 }), name: "app", line: "feat/t-14 · working", action: button("kit-space-open", { label: "Open", icon: "terminal", onClick: noop }, t) }, t))
              .child(commentRow("kit-comment", { avatar: avatar("Carla", { fill: t.ansi5, letter: t.accent_foreground }, { size: 22, radius: 6, textSize: 11 }), who: "Carla", time: "2h ago", body: "The login form works on staging now." }, t)),
          ),
      );
    const profiles = row().child(profile("kit-profile-on", { label: "Work", onClick: noop }, t)).child(profile("kit-profile-off", { off: true, onClick: noop }, t));
    const menuItems = v_flex()
      .child(menuHead("Daily", { icon: "folder" }, t))
      .w(260)
      .p(4)
      .gap(1)
      .bg(t.raised)
      .border_1()
      .border_color(t.foreground + "1F")
      .rounded(12)
      .child(menuItem("kit-mi-icon", { icon: "plus", label: "New folder…", onClick: noop }, t))
      .child(menuItem("kit-mi-dot", { dot: t.ansi4, label: "Clients", check: true, onClick: noop }, t))
      .child(menuItem("kit-mi-detail", { icon: "columns-2", label: "Split right", detail: "cmd-d", onClick: noop }, t))
      .child(menuItem("kit-mi-selected", { icon: "git-branch", label: "Selected", selected: true, onClick: noop }, t))
      .child(menuItem("kit-mi-described", { label: "Work", description: "the team's flow", check: true, onClick: noop }, t))
      .child(menuItem("kit-mi-danger", { icon: "x", label: "Remove from folder", danger: true, onClick: noop }, t))
      .child(menuItem("kit-mi-program", { program: { icon: "icons/claude.svg", tint: false }, icon: "bot", label: "Claude Code", description: "Review feat/login against main", onClick: noop }, t))
      .child(menuItem("kit-mi-disabled", { icon: "git-fork", label: "Fork into new tab", description: "Send it a message first", disabled: true, onClick: noop }, t));
    const dots = v_flex()
      .gap(8)
      .child(row().children(STATUSES.map((name) => h_flex().gap(4).items_center().text_size(TEXT.sm).text_color(t.muted).child(statusDot(t[name])).child(name))))
      .child(row().children(STATUSES.map((name) => h_flex().gap(4).items_center().text_size(TEXT.sm).text_color(t.muted).child(statusDot(t[name], { hollow: true })).child(name))));
    const steps = row().gap(16).children(
      STEPS.map((state) => h_flex().gap(6).items_center().text_size(TEXT.sm).text_color(t.muted).child(stepNode(state, t)).child(state)),
    );
    const icons = row().gap(12).children(
      ICONS.map((name) =>
        v_flex()
          .w(84)
          .gap(4)
          .items_center()
          .text_size(TEXT.xs)
          .text_color(t.muted)
          .child(icon(name, { size: 18, color: t.foreground }))
          .child(name),
      ),
    );

    const inputs = v_flex()
      .gap(8)
      .w(320)
      .child(input(this.field, t, { kind: "search" }))
      .child(input(this.quiet, t, { focused: false }))
      .child(input(this.start, t, { kind: "start", focused: false }));

    return v_flex()
      .id("kit")
      .size_full()
      .overflow_y_scrollbar()
      .bg(t.background)
      .p(16)
      .gap(20)
      .text_color(t.foreground)
      .child(section("buttons", "Buttons", t).child(buttons))
      .child(section("icon-buttons", "Icon buttons", t).child(iconButtons))
      .child(section("segments", "Segments", t).child(segments))
      .child(section("code-blocks", "Code blocks", t).child(codeBlocks))
      .child(section("diff", "Diff", t).child(diffLines))
      .child(section("pull-checks", "Pull request checks", t).child(pullChecks))
      .child(section("notice-bars", "Notice bars", t).child(noticeBars))
      .child(section("tags", "Tags", t).child(tags))
      .child(section("links", "Links", t).child(links))
      .child(section("chips", "Chips", t).child(chips))
      .child(section("status-chips", "Status chips", t).child(statusChips))
      .child(section("pills", "Pills", t).child(pills))
      .child(
        section("program-icons", "Program icons", t).child(
          row()
            .child(programIcon({ icon: iconPath("terminal"), tint: true, tile: t.accent }, {}, t))
            .child(programIcon(null, { fallback: "terminal" }, t)),
        ),
      )
      .child(section("avatars", "Avatars", t).child(row().child(avatar("nuoh", { fill: t.accent, letter: t.accent_foreground })).child(avatar("work", { fill: t.done, letter: t.accent_foreground }, { size: 28, radius: 8 }))))
      .child(section("inputs", "Inputs", t).child(inputs))
      .child(section("card-headers", "Card headers", t).child(cardHeaders))
      .child(section("pane-headers", "Pane headers", t).child(paneHeaders))
      .child(section("view-parts", "View parts", t).child(viewParts))
      .child(section("lines", "Detail lines", t).child(lines))
      .child(section("timeline", "Timeline steps", t).child(timeline))
      .child(section("checks", "Check rows", t).child(checks))
      .child(section("lanes", "Lane rows", t).child(lanes))
      .child(section("release", "Release card", t).child(release))
      .child(section("usage", "Usage limits", t).child(usage))
      .child(section("empty", "Empty states", t).child(empties))
      .child(section("last-click", "Last click", t).child(clicks))
      .child(section("profile", "Profile", t).child(profiles))
      .child(section("stats", "Stat card", t).child(stats))
      .child(section("sidebar", "Sidebar rows and rail", t).child(sidebar))
      .child(section("rows", "Rows", t).child(rows))
      .child(section("log", "Log lines", t).child(logs))
      .child(section("board", "Board and sheet", t).child(board))
      .child(section("menu-items", "Menu items", t).child(menuItems))
      .child(section("workflows-canvas", "Workflows canvas", t).child(this.canvasParts(t, noop)))
      .child(
        section("surfaces", "Surfaces", t).child(
          popover(v_flex().id("kit-popover").w(260).p(10).gap(8), t)
            .child(div().text_size(TEXT.base).text_color(t.foreground).child("A popover holds menus and drawers"))
            .child(divider(t))
            .child(div().text_size(TEXT.base).text_color(t.muted).child("A divider splits its parts")),
        ),
      )
      .child(
        section("run-popup", "Run popup", t).child(
          v_flex()
            .w(380)
            .gap(12)
            .child(trustNotice("kit-trust-notice", { title: "Written in nuoh, not by you", note: "Its agents and commands run as you. Read them before the first run:", lines: ["agent: claude", "run: bun test"], font: "JetBrains Mono" }, t))
            .child(runWorktree("kit-run-worktree", { label: "New worktree", branch: "flow/fix-login-3", font: "JetBrains Mono" }, t)),
        ),
      )
      .child(section("dots", "Dots", t).child(dots))
      .child(section("steps", "Steps", t).child(steps))
      .child(section("icons", "Icons", t).child(icons));
  }
}
