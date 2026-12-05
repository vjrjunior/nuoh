import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  anchorLine,
  anchors,
  codeLanguage,
  conflictNote,
  EXISTING,
  endingOf,
  fenceLabel,
  LOOKUP,
  lineAnchor,
  linkTarget,
  markdownBlocks,
  mentions,
  missingNames,
  onScreen,
  parseExisting,
  parseLookup,
  parseRepoMarkdown,
  pickerRows,
  REPO_MARKDOWN,
  sameText,
  slug,
  sourceOf,
  where,
  withEnding,
} from "../mods/markdown/logic.js";
import { MARKDOWN_FILE } from "../lib/paths.js";
import { removeTempDirs, tempDir } from "./helpers";

const FILE = "/w/app/abc-1234/NOTES.md";

describe("front matter", () => {
  const shown = (text: string) => markdownBlocks(text).blocks;

  test("a YAML block at the top is hidden", () => {
    expect(shown("---\ntitle: Plan\ntags: [a]\n---\n# Plan\n\nBody\n")).toEqual([{ text: "# Plan\n\nBody\n", line: 5, heading: 1 }]);
  });

  test("a block closed with three dots is hidden too", () => {
    expect(shown("---\ntitle: Plan\n...\nBody")).toEqual([{ text: "Body", line: 4 }]);
  });

  test("a rule further down stays", () => {
    const text = "# Plan\n\n---\n\nMore";
    expect(shown(text)).toEqual([{ text, line: 1, heading: 1 }]);
  });

  test("an unclosed block stays as it is", () => {
    const text = "---\ntitle: Plan\nBody";
    expect(shown(text)).toEqual([{ text, line: 1 }]);
  });

  test("Windows line endings work", () => {
    expect(shown("---\r\ntitle: Plan\r\n---\r\nBody")).toEqual([{ text: "Body", line: 4 }]);
  });
});

describe("blocks", () => {
  const DOC = [
    "---",
    "title: Plan",
    "---",
    "# Plan",
    "",
    "Intro line",
    "",
    "## Steps",
    "",
    "First step",
    "still the first",
    "",
    "Second step",
    "",
    "```sh",
    "# not a heading",
    "",
    "echo done",
    "```",
    "",
    "## Lists",
    "- item",
    "    more of it",
    "",
    "    an indented paragraph",
    "",
    "Last",
  ].join("\n");
  const texts = (line?: number) => markdownBlocks(DOC, line).blocks.map((block) => block.text.split("\n")[0]);
  const marked = (line: number) => {
    const { blocks, mark } = markdownBlocks(DOC, line);
    return mark ? blocks[mark.index].text.slice(mark.start, mark.end) : null;
  };

  test("the text is split at its headings and code fences, front matter left out, and each block keeps the file's line it starts on", () => {
    expect(markdownBlocks(DOC).blocks.map((block) => [block.line, block.text.split("\n")[0]])).toEqual([
      [4, "# Plan"],
      [8, "## Steps"],
      [15, "```sh"],
      [21, "## Lists"],
    ]);
    expect(markdownBlocks(DOC).mark).toBeNull();
  });

  test("a block that starts at a heading says its level, and one cut at a paragraph says none", () => {
    expect(markdownBlocks(DOC, 13).blocks.map((block) => block.heading ?? null)).toEqual([1, 2, null, null, 2]);
    expect(markdownBlocks("####### seven\n\n###### six").blocks.map((block) => block.heading ?? null)).toEqual([null, 6]);
  });

  test("a # inside a code fence is not a heading", () => {
    expect(texts()).not.toContain("# not a heading");
  });

  test("a line marks its paragraph, whole, in its block", () => {
    expect(marked(10)).toBe("First step\nstill the first");
    expect(marked(11)).toBe("First step\nstill the first");
    expect(marked(6)).toBe("Intro line");
    expect(marked(8)).toBe("## Steps");
  });

  test("a paragraph further down its section starts a block of its own, so it can reach the top", () => {
    expect(texts(13)).toEqual(["# Plan", "## Steps", "Second step", "```sh", "## Lists"]);
    expect(markdownBlocks(DOC, 13).mark).toEqual({ index: 2, start: 0, end: "Second step".length });
    expect(markdownBlocks(DOC, 13).blocks[2].line).toBe(13);
    expect(texts(10)).toEqual(["# Plan", "## Steps", "```sh", "## Lists"]);
  });

  test("a line in a code fence marks the whole fence, its own block", () => {
    expect(marked(16)).toBe("```sh\n# not a heading\n\necho done\n```");
    expect(markdownBlocks(DOC, 16).mark?.index).toBe(2);
    expect(texts(17)).toContain("```sh");
  });

  test("an indented paragraph doesn't start a block, which would turn it into code", () => {
    expect(marked(25)).toBe("    an indented paragraph");
    expect(texts(25)).toEqual(["# Plan", "## Steps", "```sh", "## Lists"]);
  });

  test("a blank line marks the next paragraph, and lines out of range the first or last", () => {
    expect(marked(12)).toBe("Second step");
    expect(marked(2)).toBe("# Plan");
    expect(marked(999)).toBe("Last");
  });

  test("a file without headings is one block, and an empty one has none", () => {
    expect(markdownBlocks("one\n\ntwo").blocks).toEqual([{ text: "one\n\ntwo", line: 1 }]);
    expect(markdownBlocks("").blocks).toEqual([]);
    expect(markdownBlocks("\n\n", 2).mark).toBeNull();
  });

  test("a fence at the start of a line is a code block with its language and its text without the fences", () => {
    expect(markdownBlocks(DOC).blocks[2].code).toEqual({ info: "sh", label: "sh", language: "sh", text: "# not a heading\n\necho done" });
    expect(markdownBlocks(DOC).blocks.filter((block) => block.code)).toHaveLength(1);
  });

  test("the prose around a fence stays in blocks of its own, without the fence", () => {
    const { blocks } = markdownBlocks("Before\n\n~~~~ ts title\nconst a = 1;\n~~~~\nAfter");
    expect(blocks.map((block) => [block.line, block.text, block.code?.text ?? null])).toEqual([
      [1, "Before\n", null],
      [3, "~~~~ ts title\nconst a = 1;\n~~~~", "const a = 1;"],
      [6, "After", null],
    ]);
    expect(blocks[1].code?.label).toBe("ts");
  });

  test("a fence in a list item is a code block one level in, and the list goes on after it", () => {
    expect(markdownBlocks("- step\n\n  ```sh\n  bun test\n  ```\n- next").blocks).toEqual([
      { text: "- step\n", line: 1 },
      { text: "  ```sh\n  bun test\n  ```", line: 3, code: { info: "sh", label: "sh", language: "sh", text: "bun test" }, depth: 1 },
      { text: "- next", line: 6 },
    ]);
  });

  test("the rest of the item comes after the code without its indent, so a line four spaces in stays prose", () => {
    const { blocks } = markdownBlocks("1. one\n   ```ts\n   const a = 1;\n     two spaces more\n   ```\n   still one\n\n       code of the item\n2. two");
    expect(blocks.map((block) => [block.line, block.text, block.depth ?? 0])).toEqual([
      [1, "1. one", 0],
      [2, "   ```ts\n   const a = 1;\n     two spaces more\n   ```", 1],
      [6, "still one\n\n    code of the item", 1],
      [9, "2. two", 0],
    ]);
    expect(blocks[1].code?.text).toBe("const a = 1;\n  two spaces more");
  });

  test("a fence in a nested item is two levels in, and each level picks up where its lines start", () => {
    const { blocks } = markdownBlocks("- top\n  - sub\n\n    ```sh\n    x\n    ```\n  - sub two\n- top two");
    expect(blocks.map((block) => [block.line, block.text, block.depth ?? 0])).toEqual([
      [1, "- top\n  - sub\n", 0],
      [4, "    ```sh\n    x\n    ```", 2],
      [7, "- sub two", 1],
      [8, "- top two", 0],
    ]);
  });

  test("a line back at the margin ends the item and the fence open in it", () => {
    const { blocks } = markdownBlocks("- a\n  ```sh\n  x\n\nafter");
    expect(blocks.map((block) => [block.text, block.code?.text ?? null, block.depth ?? 0])).toEqual([
      ["- a", null, 0],
      ["  ```sh\n  x\n", "x", 1],
      ["after", null, 0],
    ]);
  });

  test("a fence four spaces past its container is indented code, and one to three spaces in at the margin is a code block", () => {
    const text = "Para\n\n    ```sh\n    x\n    ```";
    expect(markdownBlocks(text).blocks).toEqual([{ text, line: 1 }]);
    expect(markdownBlocks(" ```sh\n x\n ```").blocks).toEqual([{ text: " ```sh\n x\n ```", line: 1, code: { info: "sh", label: "sh", language: "sh", text: "x" } }]);
  });

  test("a lazy line keeps its item open, and a thematic break isn't an item", () => {
    expect(markdownBlocks("- a\nlazy\n  ```sh\n  x\n  ```").blocks[1]).toMatchObject({ line: 3, depth: 1 });
    expect(markdownBlocks("- - -\n  ```sh\n  x\n  ```").blocks.map((block) => [block.code?.text ?? null, block.depth ?? 0])).toEqual([[null, 0], ["x", 0]]);
  });

  test("a line in the rest of an item marks its paragraph without the item's indent, within its block", () => {
    const { blocks, mark } = markdownBlocks("1. one\n   ```ts\n   x\n   ```\n   still one\n   and more\n2. two", 6);
    expect(mark).toEqual({ index: 2, start: 0, end: "still one\nand more".length });
    expect(blocks[2].text.slice(mark!.start, mark!.end)).toBe("still one\nand more");
  });

  test("a fence closes on the same mark at least as long, and an unclosed one runs to the end", () => {
    const { blocks } = markdownBlocks("````md\n```\ninner\n```\n````\nAfter");
    expect(blocks[0].code?.text).toBe("```\ninner\n```");
    expect(blocks[1].text).toBe("After");
    expect(markdownBlocks("```py\nprint(1)\n\n").blocks[0].code?.text).toBe("print(1)");
  });

  test("backticks after the opening mark make inline code, not a fence", () => {
    const text = "```inline``` text\n# Heading";
    expect(markdownBlocks(text).blocks.map((block) => [block.text, Boolean(block.code), block.heading ?? null])).toEqual([
      ["```inline``` text", false, null],
      ["# Heading", false, 1],
    ]);
  });

  test("a fence without a language says nothing and shows plain text", () => {
    expect(markdownBlocks("```\nplain\n```").blocks[0].code).toEqual({ info: "", label: "", language: "text", text: "plain" });
  });

  test("offsets count UTF-16 units, as the text view does", () => {
    const { blocks, mark } = markdownBlocks("# Ação 🚀\n\nPrimeiro ✅", 3);
    expect(mark).toEqual({ index: 0, start: 11, end: 21 });
    expect(blocks[0].text.slice(11, 21)).toBe("Primeiro ✅");
  });
});

describe("saving the source", () => {
  test("a file's line endings are found and kept, and texts compare without them", () => {
    expect(endingOf("a\r\nb")).toBe("\r\n");
    expect(endingOf("a\nb")).toBe("\n");
    expect(endingOf(null)).toBe("\n");
    expect(withEnding("a\nb\r\nc", "\r\n")).toBe("a\r\nb\r\nc");
    expect(withEnding("a\r\nb", "\n")).toBe("a\nb");
    expect(sameText("a\r\nb", "a\nb")).toBe(true);
    expect(sameText("a\nb", "a\nc")).toBe(false);
  });

  test("the bar says whether the file changed or went", () => {
    expect(conflictNote({ text: "x" })).toBe("The file changed on disk while you edited it.");
    expect(conflictNote({ text: null })).toBe("The file was deleted while you edited it.");
  });
});

describe("code languages", () => {
  test("names the editor lacks fall back to the closest one it has", () => {
    expect(["ts", "TypeScript", "tsx", "jsx", "javascript"].map(codeLanguage)).toEqual(["js", "js", "js", "js", "js"]);
    expect(["shell", "console", "zsh", "toml", "jsonc", "golang", "vue"].map(codeLanguage)).toEqual(["bash", "bash", "bash", "yaml", "json", "go", "html"]);
  });

  test("other names pass through in lower case, and only the first word counts", () => {
    expect(codeLanguage("Python")).toBe("python");
    expect(codeLanguage("rust ignore")).toBe("rust");
    expect(codeLanguage("{.sql}")).toBe("sql");
    expect(codeLanguage("")).toBe("text");
    expect(fenceLabel("ts title=\"a.ts\"")).toBe("ts");
  });
});

describe("links", () => {
  test("web addresses open in the browser", () => {
    expect(linkTarget(FILE, "https://example.com/t/86")).toEqual({ kind: "web", url: "https://example.com/t/86" });
    expect(linkTarget(FILE, "mailto:a@b.co")).toEqual({ kind: "web", url: "mailto:a@b.co" });
  });

  test("a relative markdown file opens next to the current one", () => {
    expect(linkTarget(FILE, "docs/plan.md")).toEqual({ kind: "markdown", path: "/w/app/abc-1234/docs/plan.md" });
    expect(linkTarget(FILE, "../README.MD")).toEqual({ kind: "markdown", path: "/w/app/README.MD" });
    expect(linkTarget(FILE, "./notes/../plan.markdown#steps")).toEqual({ kind: "markdown", path: "/w/app/abc-1234/plan.markdown", anchor: "steps" });
  });

  test("a markdown file's anchor comes decoded", () => {
    expect(linkTarget(FILE, "plan.md#decis%C3%B5es")).toEqual({ kind: "markdown", path: "/w/app/abc-1234/plan.md", anchor: "decisões" });
    expect(linkTarget(FILE, "plan.md?plain=1#L12")).toEqual({ kind: "markdown", path: "/w/app/abc-1234/plan.md", anchor: "L12" });
    expect(linkTarget(FILE, "plan.md#")).toEqual({ kind: "markdown", path: "/w/app/abc-1234/plan.md" });
    expect(linkTarget(FILE, "file:///w/plan.md#Decis%C3%B5es")).toEqual({ kind: "markdown", path: "/w/plan.md", anchor: "Decisões" });
  });

  test("absolute paths and file URLs are read as paths", () => {
    expect(linkTarget(FILE, "/tmp/other.md")).toEqual({ kind: "markdown", path: "/tmp/other.md" });
    expect(linkTarget(FILE, "file:///tmp/My%20Notes.md")).toEqual({ kind: "markdown", path: "/tmp/My Notes.md" });
  });

  test("other files open in their own app", () => {
    expect(linkTarget(FILE, "shots/01-home.png")).toEqual({ kind: "file", path: "/w/app/abc-1234/shots/01-home.png" });
  });

  test("an anchor alone points into the same page", () => {
    expect(linkTarget(FILE, "#plan")).toEqual({ kind: "anchor", anchor: "plan" });
    expect(linkTarget(FILE, "#L12")).toEqual({ kind: "anchor", anchor: "L12" });
    expect(linkTarget(FILE, "#")).toEqual({ kind: "none" });
    expect(linkTarget(FILE, "")).toEqual({ kind: "none" });
  });


  test("a path cannot climb above the root", () => {
    expect(linkTarget("/a.md", "../../b.md")).toEqual({ kind: "markdown", path: "/b.md" });
  });
});

afterEach(removeTempDirs);

describe("heading anchors", () => {
  test("a heading's slug follows GitHub's", () => {
    expect(slug("Decisions")).toBe("decisions");
    expect(slug("C++ & C#")).toBe("c--c");
    expect(slug("v1.2 Notes")).toBe("v12-notes");
    expect(slug("日本語 見出し")).toBe("日本語-見出し");
    expect(slug("Decisões")).toBe("decisões");
    expect(slug("Deciso\u0303es")).toBe("decisões");
    expect(slug("Done → proof")).toBe("done--proof");
    expect(slug("Two  spaces")).toBe("two--spaces");
    expect(slug("Ünïcödé Ä")).toBe("ünïcödé-ä");
  });

  test("marks go and their text stays", () => {
    expect(slug("**Bold** and *em* and ~~gone~~")).toBe("bold-and-em-and-gone");
    expect(slug("Use `bun test`")).toBe("use-bun-test");
    expect(slug("See [the plan](plan.md#x) and ![logo](a.png)")).toBe("see-the-plan-and-logo");
    expect(slug("<b>Hi</b> there")).toBe("hi-there");
  });

  test("an underscore stays inside a word and goes as emphasis", () => {
    expect(slug("snake_case name")).toBe("snake_case-name");
    expect(slug("_emphasis_ here")).toBe("emphasis-here");
    expect(slug("__init__")).toBe("init");
  });

  test("each heading gets a name, a repeat the first free -n", () => {
    const text = ["---", "title: x", "---", "# Plan", "", "## Steps", "", "```", "# not a heading", "```", "", "## Steps", "", "## Steps-1", "", "## Steps ##", "#"].join("\n");
    expect([...anchors(text)]).toEqual([
      ["plan", 4],
      ["steps", 6],
      ["steps-1", 12],
      ["steps-1-1", 14],
      ["steps-2", 16],
      ["", 17],
    ]);
  });

  test("an anchor finds its heading as written, then by its slug", () => {
    const text = ["# Plan", "", "## Decisões", "", "## Prior art"].join("\n");
    expect(anchorLine(text, "decisões")).toBe(3);
    expect(anchorLine(text, "Decisões")).toBe(3);
    expect(anchorLine(text, "Prior art")).toBe(5);
    expect(anchorLine(text, "nope")).toBeNull();
  });

  test("#L12 is a line, and a range its first line", () => {
    expect(lineAnchor("L12")).toBe(12);
    expect(lineAnchor("L5-L12")).toBe(5);
    expect(lineAnchor("L5-12")).toBe(5);
    expect(lineAnchor("L0")).toBeNull();
    expect(lineAnchor("l12")).toBeNull();
    expect(anchorLine("# Plan", "L40")).toBe(40);
  });
});

describe("mentions", () => {
  test("paths come from the bottom of the screen up, each once", () => {
    const text = ["● Wrote docs/plans/old.md", "  Then README.md and docs/plans/new.md", "  README.md again"].join("\n");
    expect(mentions(text)).toEqual(["README.md", "docs/plans/new.md", "docs/plans/old.md"]);
  });

  test("absolute, home and relative paths keep their form", () => {
    expect(mentions("/Users/me/w/PLAN.md ~/notes/today.md ./a/b.markdown ../c.mdx")).toEqual(["../c.mdx", "./a/b.markdown", "~/notes/today.md", "/Users/me/w/PLAN.md"]);
  });

  test("the marks agents put around a path are not part of it", () => {
    expect(mentions("⎿ Read(docs/x.md) `y.md` 'z.md' \"w.md\" [v.md] @u.md **t.md**")).toEqual(["t.md", "u.md", "v.md", "w.md", "z.md", "y.md", "docs/x.md"]);
  });

  test("a line, a column or an anchor after the path is dropped", () => {
    expect(mentions("docs/a.md:12 docs/b.md:12:3 docs/c.md#L4 docs/d.md#setup")).toEqual(["docs/d.md", "docs/c.md", "docs/b.md", "docs/a.md"]);
  });

  test("a path cut across two lines is tried whole", () => {
    expect(mentions("  ⎿ Updated docs/plans/2026-11-19-fil\n    es-and-markdown.md with 3 lines")).toContain("docs/plans/2026-11-19-files-and-markdown.md");
  });

  test("web links are skipped and file URLs read as paths", () => {
    expect(mentions("https://example.com/README.md file:///tmp/My%20Notes.md")).toEqual(["/tmp/My Notes.md"]);
  });

  test("a word glued to the path by a colon is dropped", () => {
    expect(mentions("plan:docs/z.markdown.")).toEqual(["docs/z.markdown"]);
  });

  test("other files and bare extensions are not mentions", () => {
    expect(mentions("src/main.ts notes.mdown .md package.md-lock")).toEqual([]);
  });
});

describe("which mentions exist", () => {
  function repo() {
    const top = tempDir();
    execFileSync("git", ["init", "-q", top]);
    mkdirSync(join(top, "docs/plans"), { recursive: true });
    for (const file of ["README.md", "docs/plans/a.md", "docs/RECIPE.md", "src.ts"]) writeFileSync(join(top, file), "x");
    mkdirSync(join(top, "docs/sub"), { recursive: true });
    writeFileSync(join(top, "docs/sub/RECIPE.md"), "x");
    writeFileSync(join(top, "docs/sub/more.md"), "x");
    return top;
  }

  test("relative paths are read from the terminal's folder, and only files that exist come back", () => {
    const top = repo();
    const stdout = execFileSync("sh", ["-c", EXISTING, "sh", join(top, "docs"), "plans/a.md", "../README.md", "nope.md", "plans"]).toString();
    const found = parseExisting(stdout);
    expect([...found.entries()]).toEqual([
      ["plans/a.md", `${top}/docs/plans/a.md`],
      ["../README.md", `${top}/README.md`],
    ]);
  });

  test("a bare name that isn't in the folder is looked up in the repository, two at most", () => {
    const top = repo();
    const found = new Map();
    writeFileSync(join(top, "docs/plans/RECIPE.md"), "x");
    expect(missingNames(["RECIPE.md", "docs/gone.md", "more.md", "RECIPE.md"], found)).toEqual(["RECIPE.md", "more.md"]);
    const byName = parseLookup(execFileSync("sh", ["-c", LOOKUP], { cwd: join(top, "docs/plans") }).toString(), ["RECIPE.md", "more.md"]);
    expect(byName.get("RECIPE.md")).toHaveLength(2);
    expect(byName.get("more.md")).toEqual([`${top}/docs/sub/more.md`]);
    expect([...byName.keys()].sort()).toEqual(["RECIPE.md", "more.md"]);
  });

  test("a name with accents or in another script, printed on screen, is found in the repository", () => {
    const top = repo();
    writeFileSync(join(top, "docs/sub/ação.md"), "x");
    writeFileSync(join(top, "docs/sub/日本.md"), "x");
    execFileSync("git", ["add", "docs/sub/ação.md"], { cwd: top });
    const cwd = join(top, "docs/plans");
    const candidates = mentions("Salvei ação.md e 日本.md");
    const found = parseExisting(execFileSync("sh", ["-c", EXISTING, "sh", cwd, ...candidates]).toString());
    const names = missingNames(candidates, found);
    expect(names).toEqual(["日本.md", "ação.md"]);
    const byName = parseLookup(execFileSync("sh", ["-c", LOOKUP], { cwd }).toString(), names);
    expect(onScreen(candidates, found, byName)).toEqual([`${top}/docs/sub/日本.md`, `${top}/docs/sub/ação.md`]);
  });

  test("outside a repository the lookup finds nothing", () => {
    const folder = tempDir();
    writeFileSync(join(folder, "x.md"), "x");
    expect(parseLookup(execFileSync("sh", ["-c", LOOKUP], { cwd: folder }).toString(), ["x.md"]).size).toBe(0);
  });

  test("the screen's order holds after the lookup, without repeats", () => {
    const found = new Map([["a.md", "/r/a.md"], ["../r/a.md", "/r/a.md"]]);
    const byName = new Map([["RECIPE.md", ["/r/x/RECIPE.md", "/r/y/RECIPE.md"]]]);
    expect(onScreen(["RECIPE.md", "a.md", "../r/a.md", "gone.md"], found, byName)).toEqual(["/r/x/RECIPE.md", "/r/y/RECIPE.md", "/r/a.md"]);
  });

  test("the repository's Markdown files come newest first, only Markdown", () => {
    const top = repo();
    execFileSync("touch", ["-t", "202001010000", join(top, "README.md")]);
    const listed = parseRepoMarkdown(execFileSync("sh", ["-c", REPO_MARKDOWN], { cwd: join(top, "docs") }).toString());
    expect(listed.top).toBe(execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: top }).toString().trim());
    expect(listed.files.at(-1)).toBe(`${listed.top}/README.md`);
    expect(listed.files).toHaveLength(5);
    expect(parseRepoMarkdown("/r\nsrc/x.ts\nb.md\n").files).toEqual(["/r/b.md"]);
    expect(parseRepoMarkdown("")).toEqual({ top: null, files: [] });
  });
});

describe("picker rows", () => {
  const home = "/Users/me";
  const top = "/Users/me/w/app";

  test("each row has the file's name and its folder in the repository", () => {
    expect(where(`${top}/docs/plans/a.md`, top, home)).toBe("docs/plans");
    expect(where(`${top}/README.md`, top, home)).toBe("app");
    expect(where("/Users/me/notes/a.md", top, home)).toBe("~/notes");
    expect(where(`${top}/one/two/three/four/five/six/seven/eight/a.md`, top, home)).toBe("…/three/four/five/six/seven/eight");
    expect(where(`${top}/a-rather-long-folder-name/and-another-long-one/plans/a.md`, top, home)).toBe("…/and-another-long-one/plans");
  });

  test("the screen's files come first and the repository's skip them", () => {
    const rows = pickerRows([`${top}/b.md`], [`${top}/a.md`, `${top}/b.md`], "", { top, home });
    expect(rows.screen.map((row) => row.name)).toEqual(["b.md"]);
    expect(rows.repo.map((row) => row.name)).toEqual(["a.md"]);
  });

  test("the filter matches the path in the repository, names before folders", () => {
    const repo = [`${top}/plans/x.md`, `${top}/docs/plans.md`, `${top}/other.md`];
    expect(pickerRows([], repo, "PLANS", { top, home }).repo.map((row) => row.path)).toEqual([`${top}/docs/plans.md`, `${top}/plans/x.md`]);
  });

  test("the repository's list stops at the limit", () => {
    const repo = Array.from({ length: 5 }, (_, index) => `${top}/${index}.md`);
    expect(pickerRows([], repo, "", { top, home, limit: 3 }).repo).toHaveLength(3);
  });
});

describe("the Cmd-click rule", () => {
  test("takes the same extensions as the picker and Files", () => {
    const meta = JSON.parse(readFileSync(join(import.meta.dir, "../mods/markdown/mod.json"), "utf8"));
    expect(MARKDOWN_FILE.flags).toBe("i");
    expect(meta.link_handlers).toEqual([{ kind: "file", pattern: `(?i)${MARKDOWN_FILE.source}` }]);
  });
});

describe("the picker's source", () => {
  const list = [
    { pane: "p1", terminal: "t1", tab: "tb1", cwd: "/r/a" },
    { pane: "p2", terminal: "vps/t2", tab: "tb2", cwd: "/w/b" },
  ];

  test("is the pane it was opened from, by pane then by terminal", () => {
    expect(sourceOf({ terminal: "t1", pane: "p1" }, list, null)).toEqual({ terminal: "t1", pane: "p1", cwd: "/r/a" });
    expect(sourceOf({ terminal: "t1", pane: "gone" }, list, null)).toEqual({ terminal: "t1", pane: "p1", cwd: "/r/a" });
  });

  test("without one, is the focused pane, else the first terminal of the focused tab", () => {
    expect(sourceOf({}, list, { pane: "p1", tab: "tb1" })).toEqual({ terminal: "t1", pane: "p1", cwd: "/r/a" });
    expect(sourceOf({}, list, { pane: null, tab: "tb1" })).toEqual({ terminal: "t1", pane: "p1", cwd: "/r/a" });
  });

  test("reads no screen from a terminal on another machine", () => {
    expect(sourceOf({}, list, { pane: "p2", tab: "tb2" })).toEqual({ terminal: null, pane: "p2", cwd: "/w/b" });
  });

  test("falls back to the focused terminal block", () => {
    expect(sourceOf({}, list, { pane: null, tab: "none", terminal: "t9", cwd: "/r/c" })).toEqual({ terminal: "t9", pane: null, cwd: "/r/c" });
  });
});
