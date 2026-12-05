import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import table from "../kit/file-icon-table.js";
import { iconFor, LANGUAGES, openIcon } from "../kit/icon-rules.js";
import { ICON_FOLDER, iconsOf, iconTable, LICENSE_FILE, type Manifest, PACKAGE, TABLE_FILE, tableModule, VERSION, writeIcons } from "../scripts/file-icons";
import { removeTempDirs, tempDir } from "./helpers";

afterEach(removeTempDirs);

const ICONS = join(import.meta.dir, "../kit/file-icons");
const icon = (path: string, options: { dir?: boolean; open?: boolean; light?: boolean } = {}) => iconFor(table, path, options);

describe("the icons in the repo", () => {
  test("every icon the table names is in the icons folder, and nothing else is", () => {
    const svgs = readdirSync(ICONS).filter((name) => name.endsWith(".svg"));
    expect(svgs.map((name) => name.slice(0, -4)).sort()).toEqual(iconsOf(table));
    expect(svgs).toHaveLength(1187);
  });

  test("they come from the pinned release, with its license beside them", () => {
    expect(table.version).toBe(VERSION);
    expect(readFileSync(join(ICONS, LICENSE_FILE), "utf8")).toContain("MIT License");
  });

  test("every folder icon has its open icon", () => {
    for (const closed of [table.folder, ...Object.values(table.folderNames), ...Object.values(table.light.folderNames)]) {
      expect(existsSync(join(ICONS, `${openIcon(closed)}.svg`))).toBe(true);
    }
  });

  test("every language a rule names has its icon", () => {
    expect(Object.keys(table.languageIds).sort()).toEqual([...LANGUAGES].sort());
    for (const language of LANGUAGES) expect(existsSync(join(ICONS, `${table.languageIds[language]}.svg`))).toBe(true);
    expect(table.languageIds["github-actions-workflow"]).toBe("github-actions-workflow");
  });

  test("the table's keys are lower case", () => {
    for (const names of [table.fileNames, table.fileExtensions, table.folderNames, ...Object.values(table.light)]) {
      for (const key of Object.keys(names)) expect(key).toBe(key.toLowerCase());
    }
  });
});

describe("which icon a file gets", () => {
  test("its name first, in any case", () => {
    expect(icon("package.json")).toBe("nodejs");
    expect(icon("Dockerfile")).toBe("docker");
    expect(icon("README.MD")).toBe("readme");
    expect(icon("LICENSE")).toBe("license");
    expect(icon(".gitignore")).toBe("git");
  });

  test("then its longest extension", () => {
    expect(icon("src/main.ts")).toBe("typescript");
    expect(icon("src/main.spec.ts")).toBe("test-ts");
    expect(icon("notes.draft.md")).toBe("markdown");
    expect(icon(".env.local")).toBe("tune");
  });

  test("then the plain file", () => {
    expect(icon("notes.unknownext")).toBe("file");
    expect(icon("constructor")).toBe("file");
  });

  test("a rule for its folder beats its name", () => {
    expect(icon(".config/graphqlrc")).toBe(table.fileNames[".config/graphqlrc"]);
    expect(icon("app/.config/graphqlrc")).toBe(table.fileNames[".config/graphqlrc"]);
    expect(icon("graphqlrc")).not.toBe(table.fileNames[".config/graphqlrc"]);
  });

  test("a light appearance takes the light icon where there is one", () => {
    expect(icon("Cargo.toml", { light: true })).toBe("toml_light");
    expect(icon("main.ts", { light: true })).toBe("typescript");
  });
});

describe("which icon a file gets by its language", () => {
  test("a YAML file under .github/workflows is a GitHub Actions workflow, wherever the repository sits", () => {
    expect(icon(".github/workflows/ci.yml")).toBe("github-actions-workflow");
    expect(icon(".github/workflows/nightly/release.YAML")).toBe("github-actions-workflow");
    expect(icon("/Users/me/repo/.github/workflows/ci.yaml")).toBe("github-actions-workflow");
  });

  test("outside that folder, or in another format, it keeps its own icon", () => {
    expect(icon("workflows/ci.yml")).toBe("yaml");
    expect(icon(".github/ci.yml")).toBe("yaml");
    expect(icon(".github/workflows/README.md")).toBe("readme");
    expect(icon(".github/dependabot.yml")).toBe("dependabot");
  });

  test("a folder's path rule still beats the language", () => {
    expect(icon(".github/funding.yml")).toBe("github-sponsors");
    expect(icon(".github/workflows", { dir: true })).toBe("folder-gh-workflows");
  });

  test("an SSH config by its folder or its name", () => {
    expect(icon(".ssh/config")).toBe("lock");
    expect(icon("/Users/me/.ssh/config")).toBe("lock");
    expect(icon("sshd_config")).toBe("lock");
    expect(icon("config")).toBe("file");
  });

  test("pip requirements by their folder or a name around requirements", () => {
    for (const path of ["requirements.txt", "requirements-dev.txt", "dev_requirements.in", "requirements/base.txt", "constraints.txt", "constraints/py312.txt"]) {
      expect(icon(path)).toBe("python-misc");
    }
    expect(icon("myrequirements.txt")).toBe("document");
    expect(icon("notes/base.txt")).toBe("document");
  });

  test("a Compose file under any name a Compose file takes", () => {
    expect(icon("compose.dev.yaml")).toBe("docker");
    expect(icon("my-docker-compose.yml")).toBe("docker");
    expect(icon("decompose.yml")).toBe("yaml");
  });

  test("a systemd unit by its kind, with the light icon in a light appearance", () => {
    expect(icon("deploy/app.service")).toBe("systemd");
    expect(icon("backup.timer", { light: true })).toBe("systemd_light");
    expect(icon("user.service.ts")).toBe("angular-service");
    expect(icon(".service")).toBe("file");
  });

  test("a folder never takes a file's language", () => {
    expect(icon(".github/workflows/ci.yml", { dir: true })).toBe("folder");
    expect(icon("requirements", { dir: true })).not.toBe("python-misc");
  });
});

describe("which icon a folder gets", () => {
  test("its name, open or shut", () => {
    expect(icon("src", { dir: true })).toBe("folder-src");
    expect(icon("src", { dir: true, open: true })).toBe("folder-src-open");
    expect(icon(".github", { dir: true })).toBe("folder-github");
  });

  test("other spellings of a known name", () => {
    for (const name of ["tests", "__tests__", "_tests", "-tests", ".tests"]) expect(icon(name, { dir: true })).toBe("folder-test");
  });

  test("a rule for its path beats its name, wherever it sits", () => {
    expect(icon(".github/workflows", { dir: true })).toBe("folder-gh-workflows");
    expect(icon("repo/.github/workflows", { dir: true, open: true })).toBe("folder-gh-workflows-open");
  });

  test("an unknown one gets the plain folder", () => {
    expect(icon("whatever", { dir: true })).toBe("folder");
    expect(icon("whatever", { dir: true, open: true })).toBe("folder-open");
  });

  test("a light appearance opens to the light open icon", () => {
    expect(icon("jinja", { dir: true, light: true, open: true })).toBe("folder-jinja-open_light");
  });
});

const definitions = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { iconPath: `./../icons/${id}.svg` }]));

const manifest = (changes: Partial<Manifest> = {}): Manifest => ({
  iconDefinitions: definitions(["file", "folder", "folder-open", "typescript", "folder-src", "folder-src-open", "workflow"]),
  file: "file",
  folder: "folder",
  folderExpanded: "folder-open",
  fileNames: {},
  fileExtensions: { TS: "typescript" },
  folderNames: { src: "folder-src", ".src": "folder-src", __src__: "folder-src" },
  folderNamesExpanded: { src: "folder-src-open", ".src": "folder-src-open", __src__: "folder-src-open" },
  languageIds: { ...Object.fromEntries(LANGUAGES.map((language) => [language, "typescript"])), "github-actions-workflow": "workflow", python: "typescript" },
  light: {},
  ...changes,
});

describe("building the table", () => {
  test("keys are lowered, and spellings a folder's bare name already gives are dropped", () => {
    const built = iconTable(manifest(), "1.0.0");
    expect(built.fileExtensions).toEqual({ ts: "typescript" });
    expect(built.folderNames).toEqual({ src: "folder-src" });
    expect(iconFor(built, "__src__", { dir: true })).toBe("folder-src");
  });

  test("a spelling with an icon of its own is kept", () => {
    const built = iconTable(
      manifest({ folderNames: { src: "folder-src", ".src": "folder" }, folderNamesExpanded: { src: "folder-src-open", ".src": "folder-open" } }),
      "1.0.0",
    );
    expect(built.folderNames).toEqual({ ".src": "folder", src: "folder-src" });
  });

  test("two spellings of one key with different icons fail", () => {
    expect(() => iconTable(manifest({ fileExtensions: { ts: "typescript", TS: "file" } }), "1.0.0")).toThrow("TS clashes");
  });

  test("a folder that doesn't open as its open icon fails", () => {
    expect(() => iconTable(manifest({ folderNamesExpanded: { src: "folder-open" } }), "1.0.0")).toThrow("src opens as folder-open");
  });

  test("only the languages a rule names are kept, with their light icons", () => {
    const built = iconTable(manifest({ light: { languageIds: { "github-actions-workflow": "workflow_light", toml: "toml_light" } } }), "1.0.0");
    expect(Object.keys(built.languageIds).sort()).toEqual([...LANGUAGES].sort());
    expect(built.light.languageIds).toEqual({ "github-actions-workflow": "workflow_light" });
    expect(iconFor(built, ".github/workflows/ci.yml")).toBe("workflow");
    expect(iconFor(built, ".github/workflows/ci.yml", { light: true })).toBe("workflow_light");
    expect(iconsOf(built)).toContain("workflow_light");
  });

  test("a language a rule names that the release lacks fails", () => {
    const { "github-actions-workflow": _gone, ...rest } = manifest().languageIds as Record<string, string>;
    expect(() => iconTable(manifest({ languageIds: rest }), "1.0.0")).toThrow("languageIds: no icon for github-actions-workflow");
  });

  test("a rule longer than the resolver reads fails", () => {
    expect(() => iconTable(manifest({ fileNames: { "a/b/c": "typescript" } }), "1.0.0")).toThrow("more than 2 parts");
  });

  test("the module exports the table", () => {
    const built = iconTable(manifest(), "1.0.0");
    expect(tableModule(built)).toBe(`export default ${JSON.stringify(built, null, 1)};\n`);
  });
});

describe("writing the icons", () => {
  function fakePackage(version = VERSION) {
    const dir = tempDir();
    mkdirSync(join(dir, "dist"), { recursive: true });
    mkdirSync(join(dir, "icons"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: PACKAGE, version }));
    writeFileSync(join(dir, "LICENSE"), "The MIT License (MIT)\n");
    const base = manifest();
    base.iconDefinitions.typescript = { iconPath: "./../icons/typescript.clone.svg" };
    writeFileSync(join(dir, "dist/material-icons.json"), JSON.stringify(base));
    for (const name of ["file", "folder", "folder-open", "typescript.clone", "folder-src", "folder-src-open", "workflow", "unused"]) {
      writeFileSync(join(dir, "icons", `${name}.svg`), `<svg id="${name}"/>`);
    }
    return dir;
  }

  test("copies the icons the table names under their names, the license and the table", () => {
    const out = tempDir();
    writeIcons(fakePackage(), out);
    expect(readdirSync(join(out, ICON_FOLDER)).sort()).toEqual([LICENSE_FILE, "file.svg", "folder-open.svg", "folder-src-open.svg", "folder-src.svg", "folder.svg", "typescript.svg", "workflow.svg"]);
    expect(readFileSync(join(out, ICON_FOLDER, "typescript.svg"), "utf8")).toBe('<svg id="typescript.clone"/>');
    expect(readFileSync(join(out, TABLE_FILE), "utf8")).toContain('"ts": "typescript"');
  });

  test("replaces icons a previous release left", () => {
    const out = tempDir();
    mkdirSync(join(out, ICON_FOLDER), { recursive: true });
    writeFileSync(join(out, ICON_FOLDER, "gone.svg"), "<svg/>");
    writeIcons(fakePackage(), out);
    expect(existsSync(join(out, ICON_FOLDER, "gone.svg"))).toBe(false);
  });

  test("refuses another release", () => {
    expect(() => writeIcons(fakePackage("9.9.9"), tempDir())).toThrow(`expected ${PACKAGE} ${VERSION}, found ${PACKAGE} 9.9.9`);
  });
});
