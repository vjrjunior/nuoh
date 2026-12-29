import { agentActions } from "./agent-actions";
import { canvasView } from "./canvas";
import { nuohCards } from "./cards";
import { changes } from "./changes";
import { checks } from "./checks";
import { usage } from "./usage";
import { nuohOptions } from "./options";
import { comeback } from "./comeback";
import { copyMode } from "./copy-mode";
import { equalize } from "./equalize";
import { files } from "./files";
import { nuohFrame } from "./frame";
import { gitGraphPanel } from "./git-graph-panel";
import { goTo } from "./go-to";
import { goToFile } from "./go-to-file";
import { kit } from "./kit";
import { markdown } from "./markdown";
import { moveTab } from "./move-tab";
import { navigation } from "./navigation";
import { palette } from "./palette";
import { places } from "./places";
import { ports } from "./ports";
import { rail, railKeys } from "./rail";
import type { Recipe } from "./recipe";
import { spacesTree } from "./spaces-tree";
import { workflowsView } from "./workflows";
import { worktreeLinks } from "./worktree-links";

const OWN: Recipe[] = [palette, kit, gitGraphPanel, ports, changes, checks, usage, navigation, goTo, places, spacesTree, comeback, markdown, moveTab, files, goToFile, copyMode, equalize, agentActions, worktreeLinks];
const VIEWS: Recipe[] = [workflowsView, canvasView];

export function recipesWith(extras: Recipe[]): Recipe[] {
  const taken = [...OWN, rail, ...VIEWS, railKeys, nuohFrame, nuohCards, nuohOptions].map((recipe) => recipe.name);
  for (const recipe of extras) {
    if (taken.includes(recipe.name)) throw new Error(`an extra recipe is named ${recipe.name}, which is taken`);
    taken.push(recipe.name);
  }
  return [...OWN, rail, ...VIEWS, ...extras, railKeys, nuohFrame, nuohCards, nuohOptions];
}
