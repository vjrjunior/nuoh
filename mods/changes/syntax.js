const STRING = String.raw`"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'` + "|`(?:\\\\.|[^`\\\\])*`";
const NUMBER = String.raw`\b\d[\d_a-fA-FxX]*(?:\.\d+)?\b`;
const WORD = String.raw`[\p{L}_$][\p{L}\p{N}_$]*`;
const SLASHES = String.raw`\/\/.*|\/\*.*?(?:\*\/|$)|^\s*\*(?:\s.*|\/|$)`;
const HASHES = String.raw`(?:^|(?<=\s))#.*`;
const COMMON = "if else for while do switch case default break continue return function class extends new delete in instanceof typeof try catch finally throw import export from as const let var static async await yield this super void null undefined true false";

const LANGUAGES = [
  { ends: "js jsx mjs cjs ts tsx mts cts vue svelte", comment: SLASHES, words: `${COMMON} interface type enum implements private public protected readonly abstract declare namespace satisfies keyof infer is of never unknown any string number boolean object` },
  { ends: "go rs c h cc cpp hpp cs java kt kts swift dart scala zig php proto", comment: SLASHES, words: `${COMMON} fn func fun struct impl trait mut pub use mod match self Self where package defer go chan map range select type interface enum int string bool float double char long unsigned nil guard val override final abstract private public protected internal echo array namespace foreach template using include define required late` },
  { ends: "css scss less", comment: SLASHES, words: "important media supports import from to and not" },
  { ends: "json jsonc json5", comment: SLASHES, words: "true false null" },
  { ends: "py rb sh bash zsh fish pl r ex exs", comment: HASHES, words: "if elif else fi then for while do done case esac in def class return import from as with try except finally raise lambda pass break continue and or not is None True False self async await yield global nonlocal assert del end begin rescue ensure module require unless until nil true false function local export echo set exit defmodule fn" },
  { ends: "yml yaml toml ini conf env tf hcl", comment: HASHES, words: "true false null yes no on off" },
  { ends: "sql", comment: String.raw`--.*|\/\*.*?(?:\*\/|$)`, words: "select from where join left right inner outer on group by order having limit offset insert into values update set delete create alter drop table index view as and or not null is in exists distinct union all primary key references default constraint begin commit with case when then else end returning", loose: true },
  { ends: "html htm xml svg astro", comment: "<!--.*?(?:-->|$)", words: "" },
  { ends: "lua hs elm", comment: "--.*", words: "if then else elseif end for while do repeat until function local return nil true false and or not in let where module import data type case of class instance deriving" },
].map(({ ends, comment, words, loose = false }) => ({ ends: ends.split(" "), pattern: new RegExp(`(${comment})|(${STRING})|(${NUMBER})|(${WORD})`, "gu"), words: new Set(words.split(" ")), loose }));

const NAMES = { Dockerfile: "sh", Makefile: "sh", Gemfile: "rb", Rakefile: "rb" };

export function languageOf(path) {
  const name = path.split("/").pop();
  const end = NAMES[name] ?? (name.includes(".") ? name.split(".").pop().toLowerCase() : "");
  return LANGUAGES.find((language) => language.ends.includes(end)) ?? null;
}

export function tonesIn(text, language) {
  if (!language) return [];
  const out = [];
  for (const match of text.matchAll(language.pattern)) {
    const [whole, comment, string, number, word] = match;
    const end = match.index + whole.length;
    const tone = comment ? "comment" : string ? "string" : number ? "number" : language.words.has(language.loose ? word.toLowerCase() : word) ? "keyword" : text[end] === "(" ? "function" : null;
    if (tone) out.push({ start: match.index, end, tone });
  }
  return out;
}

export function piecesOf(text, tones, changed) {
  const cuts = new Set([0, text.length]);
  for (const { start, end } of tones) cuts.add(start).add(end);
  if (changed) cuts.add(changed.start).add(changed.end);
  const edges = [...cuts].sort((a, b) => a - b);
  const out = [];
  let at = 0;
  for (let i = 0; i + 1 < edges.length; i++) {
    const start = edges[i];
    while (tones[at] && tones[at].end <= start) at += 1;
    out.push({ text: text.slice(start, edges[i + 1]), tone: tones[at] && tones[at].start <= start ? tones[at].tone : null, changed: Boolean(changed && start >= changed.start && start < changed.end) });
  }
  return out;
}

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/u;
const NARROW = /^[\x20-\x7e\u00a0-\u024f]*$/;

export function wrapPieces(pieces, width) {
  const lines = [[]];
  let left = width;
  for (const piece of pieces) {
    let rest = piece.text;
    while (rest) {
      let taken = "";
      if (NARROW.test(rest)) {
        taken = rest.slice(0, left);
        left -= taken.length;
      } else {
        for (const char of rest) {
          const size = WIDE.test(char) ? 2 : 1;
          if (size > left && (taken || left < width)) break;
          taken += char;
          left -= size;
          if (left <= 0) break;
        }
      }
      if (taken) lines.at(-1).push({ ...piece, text: taken });
      rest = rest.slice(taken.length);
      if (rest) {
        lines.push([]);
        left = width;
      }
    }
  }
  return lines;
}

export const isNarrow = (text) => NARROW.test(text);

export function linesNeeded(text, width, narrow = isNarrow(text)) {
  if (text.length <= width && narrow) return 1;
  return narrow ? Math.ceil(text.length / width) : wrapPieces([{ text }], width).length;
}
