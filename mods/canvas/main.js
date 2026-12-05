import { View } from "gpui-kit";
import { checking, props, theme } from "herdr";
import { withCamera } from "../../lib/canvas/camera.js";
import { withDocument } from "../../lib/canvas/document.js";
import { withPointer } from "../../lib/canvas/pointer.js";
import { withAgent } from "./agent.js";
import { withBar } from "./bar.js";
import { withBody } from "./body.js";
import { withData } from "./data.js";
import { withEdit } from "./edit.js";
import { withExport } from "./export.js";
import { withKeys } from "./keys.js";
import { withList } from "./list.js";
import { withNewPopup } from "./new-popup.js";
import { withPaste } from "./paste.js";
import { withBoardPointer } from "./pointer.js";

const ROLES = ["bar", "body", "list", "new", "agent", "export"];

export default class Canvas extends withKeys(withExport(withAgent(withPaste(withEdit(withBoardPointer(withBody(withDocument(withCamera(withPointer(withBar(withList(withNewPopup(withData(View)))))))))))))) {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.role = ROLES.includes(own.role) ? own.role : "body";
    this.overlay = own.overlay ?? null;
    this.closed = false;
    if (this.role === "list") return this.initList(own);
    if (this.role === "new") return this.initNew(own);
    if (this.role === "agent") return this.initAsk(own);
    if (this.role === "export") return this.initExport(own);
    this.initData();
    if (this.role === "body") {
      this.initBody(cx);
      this.initPaste();
    }
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.refreshBoards();
      cx.notify();
    });
    this.watchBoards(cx);
    if (this.role === "body") {
      cx.spawn(async (cx) => this.listen(cx));
      this.pollBoard(cx);
    }
  }

  async close() {
    this.closed = true;
    this.watch?.cancel();
    if (this.role === "body" && this.doc?.dirty) await this.write(this.doc).catch(() => {});
  }

  render(cx) {
    const t = theme();
    if (this.role === "list") return this.list(t);
    if (this.role === "new") return this.newPopup(t);
    if (this.role === "agent") return this.askPopup(t);
    if (this.role === "export") return this.exportPopup(t);
    this.followList(cx);
    if (this.role === "bar") {
      this.followAsk(cx);
      this.followExport(cx);
      return this.band(t);
    }
    this.followRequest(cx);
    this.followBoard(cx);
    this.followPictures(cx);
    const body = this.body(t);
    this.animate(cx);
    return body;
  }
}
