import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./helpers";

const recipes = readdirSync(join(repo, "mods")).filter((mod) => existsSync(join(repo, "mods", mod, "RECIPE.md")));

test("every mod's recipe shows its preview, a 1600 by 1000 PNG beside it", () => {
  expect(recipes.length).toBeGreaterThan(10);
  for (const mod of recipes) {
    const recipe = readFileSync(join(repo, "mods", mod, "RECIPE.md"), "utf8");
    expect(recipe).toMatch(/\n!\[[^\]]+\]\(preview\.png\)\n/);
    const png = readFileSync(join(repo, "mods", mod, "preview.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 1000]);
  }
});
