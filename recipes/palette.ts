import { type Copy, exact, LAYOUT, type Recipe } from "./recipe";

const QUIT = '["app.quit", {}, "App", "Quit Herdr", "exit"],';
const NAMED = [
  '["app.check_updates", {}, "App", "Check for updates", "update version release"],',
  '["app.restart", {}, "App", "Restart Herdr", "reload relaunch restart"],',
];

export const palette: Recipe = {
  name: "palette",
  mods: [{ name: "palette", from: "frame" }],
  apply({ copies, replacements }) {
    const palette = copies.palette as Copy;
    exact(palette, 'if (section !== "global") continue;', `if (section !== "global" && section !== "layout:${LAYOUT}") continue;`);
    exact(palette, QUIT, [...NAMED, QUIT].join("\n  "));
    palette.meta.overlay = { kind: "popup", at: "top", offset: 60, width: 620, height: 410 };
    replacements["app.palette"] = "palette";
  },
};
