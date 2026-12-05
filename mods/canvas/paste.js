import { exec, notify } from "herdr";
import { folderOf } from "../../lib/paths.js";
import { addNode, boxAt, relativeTo, setNode } from "./logic.js";
import { imageSize, isImageFile, parseShasum, pastedBox, pictureName } from "./picture.js";
import { dataFolder, dataPath } from "./state.js";

const PASTE_MS = 300;
const CLIPBOARD_MS = 10 * 1000;
const COPY_MS = 30 * 1000;

export const CLIPBOARD = [
  "-e", "on run argv",
  "-e", "try",
  "-e", "the clipboard as «class furl»",
  "-e", 'return "none"',
  "-e", "end try",
  "-e", "try",
  "-e", "set shot to the clipboard as «class PNGf»",
  "-e", 'set ext to "png"',
  "-e", "on error",
  "-e", "try",
  "-e", "set shot to the clipboard as «class TIFF»",
  "-e", 'set ext to "tiff"',
  "-e", "on error",
  "-e", 'return "none"',
  "-e", "end try",
  "-e", "end try",
  "-e", 'set target to (item 1 of argv) & "." & ext',
  "-e", "set f to open for access (POSIX file target) with write permission",
  "-e", "set eof f to 0",
  "-e", "write shot to f",
  "-e", "close access f",
  "-e", "return ext",
  "-e", "end run",
];

async function run(command, args, timeout = COPY_MS) {
  const result = await exec(command, args, { timeout });
  if (result.code !== 0) throw new Error(result.stderr.trim().split("\n").at(-1) || `${command} exited ${result.code}`);
  return result.stdout;
}

export const withPaste = (Base) =>
  class extends Base {
    initPaste() {
      this.pictures = new Map();
      this.copying = new Set();
      this.pointer = null;
      this.pastedAt = 0;
    }

    openText(file, text) {
      this.pictures = new Map();
      super.openText(file, text);
    }

    pastePoint() {
      const at = this.pointer;
      const view = this.viewport ?? { width: 0, height: 0 };
      const inside = at && at.x >= 0 && at.y >= 0 && at.x <= view.width && at.y <= view.height;
      return this.world(inside ? at : { x: view.width / 2, y: view.height / 2 });
    }

    paste(cx) {
      if (!this.canEdit() || this.typing || !this.lastScene) return;
      const now = Date.now();
      if (now - this.pastedAt < PASTE_MS) return;
      this.pastedAt = now;
      const file = this.doc.file;
      const world = this.pastePoint();
      cx.spawn(async (cx) => {
        let image = null;
        try {
          image = await this.clipboardImage(file);
        } catch (error) {
          notify({ title: "Canvas", body: `Could not paste the image: ${error?.message ?? error}`, level: "error" });
          return;
        }
        if (this.doc?.file !== file || !this.canEdit()) return;
        if (image) {
          if (image.picture) this.pictures.set(image.path, image.picture);
          const root = this.repoOfFile(file)?.root ?? folderOf(file);
          this.placeNew(addNode(this.doc.model, "file", pastedBox(image.size, world), { file: relativeTo(root, image.path) }), cx);
        } else {
          const text = cx.read_from_clipboard?.();
          if (typeof text !== "string" || !text.trim()) return;
          const box = boxAt("note", world);
          const made = addNode(this.doc.model, "note", { ...box, x: world.x - box.w / 2, y: world.y - box.h / 2 });
          this.placeNew({ board: setNode(made.board, made.id, { text: text.replace(/\s+$/, "") }), id: made.id }, cx);
        }
        cx.notify();
      });
    }

    placeNew(made, cx) {
      this.commit(made.board, cx);
      this.select([made.id]);
      this.publishSelection?.();
    }

    async clipboardImage(file) {
      const images = dataFolder("images");
      await run("mkdir", ["-p", images]);
      const base = `${dataFolder()}/paste-${Date.now()}`;
      const ext = (await run("osascript", [...CLIPBOARD, base], CLIPBOARD_MS)).trim();
      if (ext !== "png" && ext !== "tiff") return null;
      let draft = `${base}.${ext}`;
      try {
        if (ext === "tiff") {
          await run("sips", ["-s", "format", "png", draft, "--out", `${base}.png`]);
          await exec("rm", ["-f", draft]).catch(() => null);
          draft = `${base}.png`;
        }
        const hash = parseShasum(await run("shasum", ["-a", "256", draft]));
        if (!hash) throw new Error("the image can't be read");
        const name = pictureName(hash, draft);
        const size = imageSize(await run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "dpiWidth", "-g", "dpiHeight", draft]).catch(() => ""));
        const path = `${folderOf(file)}/${name}`;
        await run("cp", [draft, path]);
        const kept = await exec("mv", ["-f", draft, `${images}/${name}`]).catch(() => null);
        return { path, size, picture: kept?.code === 0 ? dataPath("images", name) : null };
      } finally {
        await exec("rm", ["-f", draft]).catch(() => null);
      }
    }

    pictureOf(path) {
      return this.pictures?.get(path);
    }

    followPictures(cx) {
      if (!this.doc || !this.pictures) return;
      for (const node of this.doc.model.nodes) {
        if (node.type !== "file" || !isImageFile(node.file)) continue;
        const path = this.filePath(node.file);
        if (this.pictures.has(path) || this.copying.has(path)) continue;
        this.copying.add(path);
        const pictures = this.pictures;
        cx.spawn(async (cx) => {
          const picture = await this.pictureCopy(path).catch(() => null);
          this.copying.delete(path);
          if (this.pictures !== pictures) return;
          this.pictures.set(path, picture);
          cx.notify();
        });
      }
    }

    async pictureCopy(path) {
      const hash = parseShasum(await run("shasum", ["-a", "256", path]));
      if (!hash) return null;
      const name = pictureName(hash, path);
      const images = dataFolder("images");
      await run("mkdir", ["-p", images]);
      await run("cp", [path, `${images}/${name}`]);
      return dataPath("images", name);
    }
  };
