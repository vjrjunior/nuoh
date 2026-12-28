import { GH, queryOf, readAnswer } from "../../lib/checks.js";

export async function runGh(exec, args, options) {
  for (const path of GH) {
    try {
      const result = await exec(path, args, options);
      if (result.code !== 127) return result;
    } catch {}
  }
  return null;
}

const signedOut = (result) => result.code === 4 || /gh auth login|HTTP 401|Bad credentials/i.test(result.stderr ?? "");

export async function askGithub(exec, targets) {
  const result = await runGh(exec, ["api", "graphql", "-f", `query=${queryOf(targets)}`]);
  if (!result) return { problem: "missing" };
  const answer = readAnswer(result.stdout, targets);
  if (answer) return answer;
  return signedOut(result) ? { problem: "signin" } : null;
}
