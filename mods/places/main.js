import { View, div } from "gpui-kit";
import { checking, exec, focused, nextCommand, panes, props, run, setShared, shared, spaces, window } from "herdr";
import { PLACES_KEY, keepPlaces, placeOf, readPlaces } from "../../lib/checkouts.js";
import { isWinPath } from "../../lib/paths.js";
import { PS_PREFIX } from "../../lib/powershell.js";
import { Chooser } from "./chooser.js";
import { EXISTING, EXISTING_PS, KEEP_MS, TAB_REQUEST, freshRequest, parseFolders, tabArgs } from "./logic.js";

const PLACES = { name: "places" };

export default class Places extends View {
  init(given, cx) {
    const own = { ...(props() ?? {}), ...(given && typeof given === "object" ? given : {}) };
    this.role = own.role === "worker" ? "worker" : "chooser";
    if (this.role === "chooser") {
      this.chooser = new Chooser(own, cx);
      return;
    }
    this.taken = null;
    if (checking()) return;
    this.keep();
    cx.timer.every(KEEP_MS, () => this.keep());
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (typeof command !== "string") return;
        if (command === "tab") await this.newTab();
        else if (command === "new") run("mod.open", PLACES);
      }
    });
  }

  keep() {
    const { places, changed } = keepPlaces(spaces() ?? [], panes() ?? [], shared(PLACES_KEY));
    if (changed) setShared(PLACES_KEY, places);
  }

  async newTab() {
    const request = freshRequest(shared(TAB_REQUEST), this.taken, Date.now());
    if (request) this.taken = request.at;
    const id = request?.space ?? focused()?.space ?? null;
    const space = (spaces() ?? []).find((candidate) => candidate.id === id) ?? null;
    const folder = space ? placeOf(space, panes() ?? [], readPlaces(shared(PLACES_KEY))) : null;
    const wins = !space?.machine && !String(folder ?? "").startsWith("/") && (window()?.platform === "windows" || isWinPath(folder));
    const there = folder
      ? await (wins
          ? exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS_PREFIX + EXISTING_PS([folder])])
          : exec("sh", ["-c", EXISTING, "sh", folder], space.machine ? { on: space.machine } : {}))
          .then(
            (out) => parseFolders(out.stdout).includes(folder),
            () => false,
          )
      : false;
    run("tab.new", tabArgs({ space: space?.id ?? null, folder: there ? folder : null, request }));
  }

  render(cx) {
    return this.role === "worker" ? div() : this.chooser.render(cx);
  }
}
