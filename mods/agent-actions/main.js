import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { appIo } from "./io.js";
import { SessionPopup } from "./session.js";

export default class AgentActions extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    if (checking()) return;
    if (own.action === "session") this.popup = new SessionPopup(own, appIo(), cx);
  }

  render(cx) {
    return this.popup ? this.popup.render(cx) : div();
  }
}
