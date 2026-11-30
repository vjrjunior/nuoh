import { View } from "gpui-kit";
import { checking, props, theme, window } from "herdr";
import { withActions } from "./actions.js";
import { withBar } from "./bar.js";
import { withBody } from "./body.js";
import { withCamera } from "./camera.js";
import { withData } from "./data.js";
import { withDoc } from "./doc.js";
import { withEdits } from "./edits.js";
import { withFields } from "./fields.js";
import { withKeys } from "./keys.js";
import { withNewPopup } from "./new-popup.js";
import { withPlacePopup } from "./place-popup.js";
import { withPointer } from "./pointer.js";
import { withRunPopup } from "./run-popup.js";
import { withSwitcher } from "./switcher.js";

const ROLES = ["bar", "body", "run", "switcher", "move", "folder", "new"];
const AGO_MS = 30000;

export default class Workflows extends withKeys(withPointer(withCamera(withActions(withEdits(withFields(withDoc(withBody(withBar(withSwitcher(withRunPopup(withPlacePopup(withNewPopup(withData(View)))))))))))))) {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.role = ROLES.includes(own.role) ? own.role : "body";
    this.repo = own.repo ?? null;
    this.bun = own.bun ?? null;
    this.overlay = own.overlay ?? null;
    if (this.role === "run") return this.initRun(own);
    if (this.role === "move" || this.role === "folder") return this.initPlace(own);
    if (this.role === "new") return this.initNew(own);
    this.paths = null;
    this.workflows = [];
    this.runs = {};
    this.newest = {};
    this.busy = null;
    this.watches = [];
    this.closed = false;
    this.problem = null;
    this.loadedFor = undefined;
    this.loading = false;
    if (this.role === "body") this.initBoard(cx);
    if (this.role === "bar") this.titleState = null;
    if (checking() || !this.repo || !this.bun) return;
    cx.spawn(async (cx) => this.start(cx).catch((error) => this.fail(error, cx)));
    if (this.role !== "switcher") cx.timer.every(AGO_MS, (cx) => window()?.visible !== false && cx.notify());
  }

  async close() {
    this.closed = true;
    for (const watch of this.watches) watch.cancel();
    if (this.role === "body" && this.doc?.dirty) await this.write(this.doc).catch(() => {});
  }

  render(cx) {
    const t = theme();
    if (this.role === "run") return this.runPopup(t);
    if (this.role === "move" || this.role === "folder") return this.placePopup(t);
    if (this.role === "new") return this.newPopup(t);
    this.follows(cx);
    if (this.role === "switcher") return this.switcher(t);
    if (this.role === "body") {
      const body = this.body(t);
      this.animate(cx);
      return body;
    }
    if (this.role === "bar") return this.band(t);
    return this.body(t);
  }
}
