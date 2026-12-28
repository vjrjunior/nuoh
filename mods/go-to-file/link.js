import { exec } from "herdr";
import { editorName, openInEditor } from "../../lib/open-file.js";
import { kindOfFile } from "../../lib/paths.js";

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine || !editorName()) return "pass";
  if (kindOfFile(link.path) !== "text") return "pass";
  const isFile = await exec("test", ["-f", link.path]).then((result) => result.code === 0, () => false);
  if (!isFile) return "pass";
  openInEditor(link.path, { line: link.line, column: link.column });
  return "handled";
}
