import { v_flex } from "gpui-base";
import { closeOverlay, exec, home, notify, openOverlay, readTextFile, settings, theme, writeTextFile } from "herdr";
import { boardColor, button, EDGE, menuHead, menuItem } from "../../kit/kit.js";
import { folderOf, nameOf, shortFolder } from "../../lib/paths.js";
import { boardName, parseCanvas, relativeTo } from "./logic.js";
import { absoluteFile, boardSvg, EXPORT_POPUP, exportTarget, imageMime, isImageFile, KINDS, pngScale } from "./picture.js";
import { dataFolder, setView, viewState } from "./state.js";

const EXPORT_MS = 10 * 1000;
const READ_MS = 30 * 1000;
const EXEC_MAX = 8 * 1024 * 1024;
const PNG_MS = 120 * 1000;

function uiFont() {
  const font = settings()?.ui_font;
  return typeof font === "string" && font ? font : "Geist";
}

function failure(result, program) {
  const lines = String(result?.stderr ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.find((line) => line.startsWith("Error")) ?? lines.at(-1) ?? `${program} exited ${result?.code}`;
}

export const withExport = (Base) =>
  class extends Base {
    bandActions(t) {
      const file = this.shownFile();
      return [button("canvas-export", { label: "Export", icon: "image", variant: "ghost", size: "sm", disabled: !file, stop: true, onClick: () => this.openExport() }, t), ...(super.bandActions?.(t) ?? [])];
    }

    openExport() {
      const file = this.shownFile();
      if (!file) return;
      openOverlay({ mod: "canvas", kind: "popup", width: EXPORT_POPUP.width, height: EXPORT_POPUP.height, props: { role: "export", file } });
    }

    initExport(own) {
      this.exportFile = typeof own.file === "string" ? own.file : null;
    }

    exportPopup(t) {
      const name = boardName(this.exportFile ?? "");
      return v_flex()
        .id("canvas-export-popup")
        .size_full()
        .p(6)
        .gap(2)
        .child(menuHead("Export this canvas", { icon: "image" }, t))
        .child(menuItem("canvas-export-svg", { icon: "shapes", label: "Export SVG", description: `${name}.svg, beside the board`, onClick: () => this.pickExport("svg") }, t))
        .child(menuItem("canvas-export-png", { icon: "image", label: "Export PNG", description: `${name}.png, at twice the size`, onClick: () => this.pickExport("png") }, t));
    }

    pickExport(kind) {
      if (!this.exportFile) return;
      setView({ export: { file: this.exportFile, kind, at: Date.now() } });
      closeOverlay(this.overlay);
    }

    followExport(cx) {
      const request = viewState().export ?? null;
      if (this.exportedAt === undefined) {
        this.exportedAt = request?.at ?? null;
        return;
      }
      if (!request?.at || request.at === this.exportedAt) return;
      this.exportedAt = request.at;
      if (Date.now() - request.at > EXPORT_MS || !KINDS.includes(request.kind) || !request.file) return;
      cx.spawn(async () => this.exportBoard(request.file, request.kind));
    }

    async embedded(board, root) {
      const out = {};
      for (const node of board.nodes) {
        if (node.type !== "file" || !isImageFile(node.file)) continue;
        const read = await exec("base64", ["-i", absoluteFile(root, node.file)], { timeout: READ_MS }).catch(() => null);
        const data = read?.code === 0 && read.stdout.length < EXEC_MAX - 64 ? read.stdout.replace(/\s+/g, "") : "";
        if (data) out[node.id] = `data:${imageMime(node.file)};base64,${data}`;
      }
      return out;
    }

    async exportBoard(file, kind) {
      const target = exportTarget(file, kind);
      try {
        const text = await readTextFile(file);
        const board = text == null ? null : parseCanvas(text).board;
        if (!board) throw new Error(`${nameOf(file)} can't be read`);
        if (!board.nodes.length) throw new Error("the canvas is empty");
        const root = this.repoOfFile(file)?.root ?? folderOf(file);
        const t = theme();
        const scale = kind === "png" ? pngScale(board) : 1;
        const svg = boardSvg(board, { colors: t, look: (color) => boardColor(color, t), font: uiFont(), images: await this.embedded(board, root), scale, edgeWidth: EDGE.width });
        const folder = dataFolder();
        await exec("mkdir", ["-p", folder]);
        const draft = `${folder}/export-${Date.now()}.svg`;
        await writeTextFile(draft, svg, null);
        const dpi = String(Math.round(72 * scale));
        const done = kind === "png" ? await exec("sips", ["-s", "format", "png", "-s", "dpiWidth", dpi, "-s", "dpiHeight", dpi, draft, "--out", target], { timeout: PNG_MS }) : await exec("mv", ["-f", draft, target]);
        await exec("rm", ["-f", draft]).catch(() => null);
        if (done.code !== 0) throw new Error(failure(done, kind === "png" ? "sips" : "mv"));
        const shown = this.repoOfFile(file) ? relativeTo(root, target) : shortFolder(target, home());
        notify({ title: "Canvas", body: `Saved ${shown}, beside the board.`, level: "success" });
      } catch (error) {
        notify({ title: "Canvas", body: `Could not export ${kind.toUpperCase()}: ${error?.message ?? error}`, level: "error" });
      }
    }
  };
