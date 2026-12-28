import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, setShared, shared, theme } from "herdr";
import { heading, MENU_ITEM, menuItem } from "../../kit/kit.js";
import { AGENT_KEY } from "./logic.js";

const PAD = 5;
const TITLE = 26;

export const AGENT_MENU = { role: "agents", width: 260, height: (count) => PAD * 2 + TITLE + count * MENU_ITEM };

export class AgentMenu {
  constructor({ choices = [], current = null, place = null, overlay = null }) {
    Object.assign(this, { choices, current, place, overlay });
  }

  choose(address) {
    setShared(AGENT_KEY, { ...(shared(AGENT_KEY) ?? {}), [this.place]: address });
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme();
    return v_flex()
      .id("changes-agents")
      .size_full()
      .p(PAD)
      .child(h_flex().h(TITLE).flex_none().px(8).items_center().child(heading("Send the notes to", t)))
      .children(this.choices.map(({ address, title, program }) => menuItem(`changes-agent-${address}`, { label: title, program, icon: "bot", check: address === this.current, onClick: () => this.choose(address) }, t)));
  }
}
