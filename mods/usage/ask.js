import { NOT_INSTALLED, readAnswer } from "../../lib/usage.js";

export const DEADLINE_S = 20;
const EXEC_MS = (DEADLINE_S + 10) * 1000;

const START = `
command -v "$1" >/dev/null 2>&1 || exit ${NOT_INSTALLED}
dir=$(mktemp -d) || exit 1
trap 'rm -rf "$dir"' EXIT
mkfifo "$dir/in" "$dir/out" || exit 1
ask() {
  "$@" <"$dir/in" >"$dir/out" 2>/dev/null &
  pid=$!
  (
    left=${DEADLINE_S}
    while [ "$left" -gt 0 ] && kill -0 "$pid" 2>/dev/null; do sleep 1; left=$((left - 1)); done
    kill -9 "$pid" 2>/dev/null
  ) >/dev/null 2>&1 &
  exec 3>"$dir/in" 4<"$dir/out"
}
finish() {
  exec 3>&- 4<&-
  kill "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
}
`;

const CLAUDE = `${START}
DISABLE_AUTOUPDATER=1 ask "$1" -p --safe-mode --no-session-persistence --input-format stream-json --output-format stream-json --verbose
printf '%s\\n' '{"type":"control_request","request_id":"nuoh","request":{"subtype":"get_usage","skip_behaviors":true}}' >&3
while IFS= read -r line <&4; do
  case $line in *'"control_response"'*) printf '%s\\n' "$line"; break ;; esac
done
finish
exit 0
`;

const CODEX = `${START}
ask "$1" app-server
printf '%s\\n' '{"method":"initialize","id":1,"params":{"clientInfo":{"name":"nuoh","title":"nuoh","version":"1"}}}' '{"method":"initialized"}' '{"method":"account/rateLimits/read","id":2}' >&3
while IFS= read -r line <&4; do
  case $line in *'"id":2,'* | *'"id":2}'*) printf '%s\\n' "$line"; break ;; esac
done
finish
exit 0
`;

export const SCRIPTS = { claude: CLAUDE, codex: CODEX };

export async function askProgram(id, { exec, cwd }) {
  try {
    return readAnswer(id, await exec("sh", ["-c", SCRIPTS[id], "sh", id], { cwd, timeout: EXEC_MS }));
  } catch {
    return readAnswer(id, null);
  }
}
