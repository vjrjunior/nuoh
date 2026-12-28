import { placeKey } from "./find-files.js";

export const GH = ["gh", "/opt/homebrew/bin/gh", "/usr/local/bin/gh"];
export const CHECKS_KEY = "checks.state";
export const FAILED = new Set(["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED", "ERROR"]);
export const LONG_RUN_MS = 5 * 60 * 1000;
export const HOT_MS = 3 * 60 * 1000;
export const WAIT = { running: 20 * 1000, idle: 2 * 60 * 1000, low: 10 * 60 * 1000 };
export const LOW_POINTS = 500;
export const MOST_TOLD = 200;
const MOST_CONTEXTS = 100;

const REMOTE = /^(?:https?:\/\/(?:[^@/]+@)?(?:www\.)?github\.com\/|(?:ssh:\/\/)?(?:[^@/]+@)?(?:ssh\.)?github\.com(?:-[\w.-]+)?(?::\d+\/|[:/]))([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i;

export function parseRemote(url) {
  const found = REMOTE.exec(String(url ?? "").trim());
  return found ? { owner: found[1], name: found[2] } : null;
}

const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const fullName = ({ owner, name }) => `${owner}/${name}`;
const targetKey = (target) => `${fullName(target).toLowerCase()}#${target.branch}`;

export function targetsOf(checkouts) {
  const targets = new Map();
  for (const { repo, branch } of checkouts) if (repo && branch) targets.set(targetKey({ ...repo, branch }), { ...repo, branch });
  return [...targets.values()];
}

const FIELDS = `number url headRefOid headRepository{nameWithOwner} commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:${MOST_CONTEXTS}){totalCount nodes{__typename ... on CheckRun{name status conclusion detailsUrl startedAt checkSuite{workflowRun{event workflow{name}}}} ... on StatusContext{context state targetUrl createdAt}}}}}}}`;
const pullsOf = (branch) => `pullRequests(headRefName:${JSON.stringify(branch)},states:OPEN,first:10,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{${FIELDS}}}`;

export function queryOf(targets) {
  const parts = targets.map((target, index) => `r${index}:repository(owner:${JSON.stringify(target.owner)},name:${JSON.stringify(target.name)}){nameWithOwner ${pullsOf(target.branch)} parent{nameWithOwner ${pullsOf(target.branch)}}}`);
  return `query{rateLimit{remaining} ${parts.join(" ")}}`;
}

const JOB = /\/actions\/runs\/(\d+)\/job\/(\d+)/;

function readContext(node) {
  if (node.__typename === "StatusContext") {
    const state = FAILED.has(node.state) ? "failed" : node.state === "SUCCESS" ? "passed" : "running";
    return { key: `status:${node.context}`, name: node.context, state, url: node.targetUrl ?? null, job: null, at: node.createdAt ?? "" };
  }
  const run = node.checkSuite?.workflowRun;
  const state = node.status !== "COMPLETED" ? "running" : FAILED.has(node.conclusion) ? "failed" : node.conclusion === "CANCELLED" || node.conclusion === "STALE" ? "cancelled" : "passed";
  return { key: `${run?.workflow?.name ?? ""}:${run?.event ?? ""}:${node.name}`, name: node.name, state, url: node.detailsUrl ?? null, job: JOB.exec(node.detailsUrl ?? "")?.[2] ?? null, at: node.startedAt ?? "" };
}

export function summarize(rollup) {
  const latest = new Map();
  for (const node of rollup?.contexts?.nodes ?? []) {
    if (!node) continue;
    const one = readContext(node);
    const before = latest.get(one.key);
    if (!before || one.at >= before.at) latest.set(one.key, one);
  }
  const all = [...latest.values()];
  const count = (state) => all.filter((one) => one.state === state).length;
  const failed = all.filter((one) => one.state === "failed").map(({ name, url, job }) => ({ name, url, job }));
  const hidden = (rollup?.contexts?.totalCount ?? 0) > MOST_CONTEXTS;
  if (hidden && !failed.length && FAILED.has(rollup.state)) failed.push({ name: "One of the other checks", url: null, job: null });
  const running = count("running") || (hidden && !failed.length && rollup.state === "PENDING" ? 1 : 0);
  const cancelled = count("cancelled");
  const state = failed.length ? "failing" : running ? "running" : !all.length ? "none" : cancelled === all.length ? "cancelled" : "passed";
  return { state, total: all.length, running, failed };
}

function pullOf(repository, target) {
  const here = (repository?.pullRequests?.nodes ?? []).find((pull) => same(pull.headRepository?.nameWithOwner, repository.nameWithOwner));
  if (here) return { pull: here, repo: repository.nameWithOwner };
  const parent = repository?.parent;
  const there = (parent?.pullRequests?.nodes ?? []).find((pull) => same(pull.headRepository?.nameWithOwner, repository.nameWithOwner ?? fullName(target)));
  return there ? { pull: there, repo: parent.nameWithOwner } : null;
}

export function readAnswer(text, targets) {
  let data = null;
  try {
    data = JSON.parse(text)?.data ?? null;
  } catch {}
  if (!data) return null;
  const pulls = new Map();
  targets.forEach((target, index) => {
    const found = pullOf(data[`r${index}`], target);
    if (!found) return;
    const { pull, repo } = found;
    pulls.set(targetKey(target), { repo, number: pull.number, url: pull.url, sha: pull.headRefOid, ...summarize(pull.commits?.nodes?.[0]?.commit?.statusCheckRollup) });
  });
  return { pulls, remaining: data.rateLimit?.remaining ?? null };
}

export function stateOf(checkouts, pulls, problem = null) {
  const state = {};
  for (const { on, root, repo, branch } of checkouts) {
    if (!repo || !branch) continue;
    const pull = problem ? null : pulls.get(targetKey({ ...repo, branch }));
    if (problem) state[placeKey(on, root)] = { problem };
    else if (pull) state[placeKey(on, root)] = { ...pull, branch };
  }
  return state;
}

export const pullKey = (pull) => `${pull.repo}#${pull.number}`;

export function failuresToTell({ checkouts, state, told, since, followed = {}, now }) {
  const next = { ...told };
  const waiting = {};
  const news = [];
  for (const checkout of checkouts) {
    const pull = state[placeKey(checkout.on, checkout.root)];
    if (pull?.state !== "failing") continue;
    const key = pullKey(pull);
    if (next[key] === pull.sha) continue;
    const first = since[key]?.sha === pull.sha ? since[key].at : now;
    if (pull.running && now - first < LONG_RUN_MS) {
      waiting[key] = { sha: pull.sha, at: first };
      continue;
    }
    delete next[key];
    next[key] = pull.sha;
    if (!followed[checkout.root]) news.push({ checkout, pull });
  }
  return { news, told: Object.fromEntries(Object.entries(next).slice(-MOST_TOLD)), since: waiting };
}

export function noticeOf({ checkout, pull }) {
  const names = pull.failed.slice(0, 3).map((one) => one.name);
  const more = pull.failed.length - names.length;
  return { title: `Checks failed on ${checkout.branch}`, body: `${names.join(", ")}${more ? ` and ${more} more` : ""} · ${pull.repo.split("/").at(-1)} #${pull.number}` };
}

export function nextWait({ state, remaining, pushedAt, now }) {
  if (remaining != null && remaining < LOW_POINTS) return WAIT.low;
  if (Object.values(state).some((pull) => pull.running > 0) || now - pushedAt < HOT_MS) return WAIT.running;
  return WAIT.idle;
}

export function failingMark(pull) {
  if (pull?.state !== "failing") return null;
  return { label: "failing", tone: "blocked", tooltip: `Checks failed: ${pull.failed.map((one) => one.name).join(", ")}` };
}
