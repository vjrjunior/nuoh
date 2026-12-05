import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { appIo } from "./io.js";
import { ReviewPopup } from "./review.js";
import { SessionPopup } from "./session.js";

export default class AgentActions extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    if (checking()) return;
    if (own.action === "session") this.popup = new SessionPopup(own, appIo(), cx);
    else if (own.action === "codex") this.popup = new SessionPopup(own, appIo(), cx, "codex");
    else if (own.action === "review") this.popup = new ReviewPopup(own, appIo(), cx);
  }

  close() {
    if (this.popup) this.popup.done = true;
  }

  render(cx) {
    return this.popup ? this.popup.render(cx) : div();
  }
}
