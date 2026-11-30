import { afterEach, expect, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../scripts/files";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

test("writeAtomic replaces the file and leaves no temporary file", () => {
  const dir = tempDir();
  const path = join(dir, "record.json");
  writeFileSync(path, "old");
  writeAtomic(path, "new");
  expect(readFileSync(path, "utf8")).toBe("new");
  expect(readdirSync(dir)).toEqual(["record.json"]);
});

test("writeAtomic can write its temporary file elsewhere", () => {
  const dir = tempDir();
  const state = tempDir();
  writeAtomic(join(dir, "keys.json"), "{}", join(state, "keys.tmp"));
  expect(readFileSync(join(dir, "keys.json"), "utf8")).toBe("{}");
  expect(readdirSync(state)).toEqual([]);
});

test("a failed swap removes the temporary file and keeps the old one", () => {
  const dir = tempDir();
  mkdirSync(join(dir, "taken", "inside"), { recursive: true });
  expect(() => writeAtomic(join(dir, "taken"), "new")).toThrow();
  expect(readdirSync(dir)).toEqual(["taken"]);
});
