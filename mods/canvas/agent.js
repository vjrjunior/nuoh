import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { agents, closeOverlay, focused, notify, openOverlay, panes, readTextFile, run } from "herdr";
import { button, menuHead, menuItem, TEXT } from "../../kit/kit.js";
import { ASK, askHeight, askMessage, parseCanvas, relativeTo, repoAgents } from "./logic.js";
import { setView, viewState } from "./state.js";

const RESTORE_MS = 1000;
const ASK_MS = 10 * 1000;

export const withAgent = (Base) =>
  class extends Base {
    publishSelection() {
      const file = this.doc?.file ?? null;
      const next = { file, nodes: [...this.sel.nodes], edges: this.sel.edge ? [this.sel.edge] : [] };
      const now = viewState().selection;
      if (now && now.file === next.file && JSON.stringify(now.nodes) === JSON.stringify(next.nodes) && JSON.stringify(now.edges) === JSON.stringify(next.edges)) return;
      setView({ selection: next });
    }

    shownSelection() {
      const selection = viewState().selection;
      return selection && selection.file === this.shownFile() && (selection.nodes.length || selection.edges.length) ? selection : null;
    }

    bandActions(t) {
      const ready = this.shownSelection() != null;
      return [button("canvas-ask", { label: "Ask agent", icon: "bot", variant: "ghost", size: "sm", disabled: !ready, stop: true, onClick: (cx) => this.openAsk(cx) }, t)];
    }

    openAsk(cx) {
      const selection = this.shownSelection();
      const file = this.shownFile();
      const repo = file ? this.repoOfFile(file) : null;
      if (!selection || !repo) return;
      cx.spawn(async (cx) => {
        const board = parseCanvas((await readTextFile(file).catch(() => null)) ?? "").board;
        if (!board) return;
        const message = askMessage(relativeTo(repo.root, file), board, selection.nodes, selection.edges);
        const list = repoAgents(agents() ?? [], panes() ?? [], this.folderRepos, repo.main).map((agent) => ({ address: agent.address, pane: agent.pane, status: agent.status, program: agent.program, title: agent.title, space: agent.space_name, tab: agent.tab_name }));
        const spaces = Object.entries(this.spaceRepos).filter(([, one]) => one.main === repo.main).map(([id]) => id);
        const here = focused()?.space;
        const space = spaces.includes(here) ? here : (spaces[0] ?? null);
        openOverlay({ mod: "canvas", kind: "popup", width: ASK.width, height: askHeight(list.length), props: { role: "agent", agents: list, message, space, folder: repo.root } });
      });
    }

    initAsk(own) {
      this.askAgents = Array.isArray(own.agents) ? own.agents : [];
      this.askText = typeof own.message === "string" ? own.message : "";
      this.askSpace = own.space ?? null;
      this.askFolder = own.folder ?? null;
    }

    askPopup(t) {
      const rows = this.askAgents.map((agent) =>
        menuItem(
          `canvas-ask-${agent.address}`,
          {
            program: agent.program,
            dot: agent.status ? t[agent.status] : undefined,
            label: agent.title || agent.program?.name || agent.address,
            description: [agent.space, agent.tab, agent.status].filter(Boolean).join(" · "),
            onClick: () => this.pickAgent(agent.address),
          },
          t,
        ),
      );
      return v_flex()
        .id("canvas-ask-popup")
        .size_full()
        .p(6)
        .gap(2)
        .child(menuHead("Ask an agent in this repository", { icon: "bot" }, t))
        .child(
          v_flex()
            .id("canvas-ask-rows")
            .max_h(ASK.max * ASK.row)
            .overflow_y_scrollbar()
            .gap(1)
            .when(!rows.length, (el) => el.child(div().p(8).text_size(TEXT.base).text_color(t.unknown).child("No agent works in this repository yet.")))
            .children(rows),
        )
        .child(div().h(1).mx(4).my(4).bg(t.foreground + "14"))
        .child(menuItem("canvas-ask-new", { icon: "plus", label: "New Claude", description: "in a new tab, with the question to paste", disabled: !this.askSpace, onClick: () => this.newClaude() }, t));
    }

    pickAgent(address) {
      setView({ ask: { terminal: address, message: this.askText, at: Date.now() } });
      closeOverlay(this.overlay);
    }

    newClaude() {
      setView({ ask: { terminal: null, message: this.askText, space: this.askSpace, folder: this.askFolder, at: Date.now() } });
      closeOverlay(this.overlay);
    }

    followAsk(cx) {
      const ask = viewState().ask ?? null;
      if (this.askedAt === undefined) {
        this.askedAt = ask?.at ?? null;
        return;
      }
      if (!ask?.at || ask.at === this.askedAt) return;
      this.askedAt = ask.at;
      if (Date.now() - ask.at > ASK_MS) return;
      cx.spawn(async (cx) => this.deliver(ask, cx));
    }

    deliver(ask, cx) {
      const before = typeof cx.read_from_clipboard === "function" ? cx.read_from_clipboard() : undefined;
      cx.write_to_clipboard(ask.message);
      if (!ask.terminal) {
        run("tab.new", { space: ask.space, folder: ask.folder, argv: ["claude"] });
        notify({ title: "Canvas", body: "The question is in the clipboard: paste it into Claude once it is ready." });
        return;
      }
      run("layout.select", { stack: "views", child: "workspace" });
      run("pane.focus", { terminal: ask.terminal });
      run("terminal.paste");
      if (before === undefined) return;
      cx.timer.after(RESTORE_MS, (cx) => {
        if (cx.read_from_clipboard?.() === ask.message) cx.write_to_clipboard(before);
      });
    }
  };
