import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// #360, README Working rules. Spec references (R7, Q2, P8, etc.) are not audit IDs.
function ids(text: string): Set<string> {
  const found = new Set<string>();
  const pattern = /\b(AER|MC|RB|[ANVGMECSDOU])(\d+)([a-z]?)\b(?:(?: to |[-–])\1(\d+)\b)?/g;
  for (const [, family, start, suffix = "", end] of text.matchAll(pattern)) {
    if (!family || !start) continue;
    found.add(family + start + suffix);
    for (let n = Number(start) + 1; n <= Number(end); n++) found.add(family + n);
  }
  return found;
}

// RULES Open questions (Victory and map notes) reserves V54–V57 and
// distinguishes Crimea hex V39 from the genuine Vichy assumption V39.
const hexNames = /\bhex(?:es)? V39\b|"V39"|slivers S42, V39|\b(?:V5[4-7]|DD19|EE19|AA7)\b/g;
const root = fileURLToPath(new URL("../src/", import.meta.url));
const markers = new Set<string>();
// These built rows already cite their ID in ordinary comments (some continue
// onto a second line). Require the citation to stay present in source.
const plainCitations = new Set([
  "AER7", "AER11", "AER31", "N4", "N18", "N36", "RB4", "RB7", "RB8", "V9", "V33",
]);
const citations = new Set<string>();
// Older audit rows identify the implementation by name, without an inline ID.
const implementations = new Map([
  ["M9", "ARMOR_ZOC_TYPES"], ["M10", "ZOC_EXIT_COST"],
  ["S3", "SUPPLY_EFFECTS_ENABLED"], ["V8", "settleConquests"],
]);
for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
  if (!/\.(ts|tsx|js|jsx|css)$/.test(file)) continue;
  for (const line of readFileSync(join(root, file), "utf8").split("\n")) {
    const declaration = line.match(/^export (?:const|function) (\w+)/);
    if (declaration?.[1]) citations.add(declaration[1]);
    const comment = line.match(/\/\/.*|\/\*.*|^\s*\* .*/)?.[0]?.replace(hexNames, "");
    if (!comment) continue;
    for (const id of ids(comment)) citations.add(id);
    const parts = comment.split("TODO(verify)");
    for (const tail of parts.slice(1)) {
      // Some naval comments put a spec citation before the ID. Drop trailing
      // spec references such as "spec 09 C4" and retain spec 11's E8 marker.
      const references = tail.replace(/spec \d+ [CD]\d+/gi, "").replace(/R\d+\/C\d+/g, "");
      for (const id of ids(references)) markers.add(id);
    }
    const preceding = comment.match(/\b([A-Z]+\d+[a-z]?) TODO\(verify\)/);
    if (preceding?.[1]) markers.add(preceding[1]);
  }
}

const rules = readFileSync(new URL("../docs/RULES.md", import.meta.url), "utf8");
const open = rules.split("## Open questions")[1]?.replace(hexNames, "") ?? "";
// A dedicated bullet lists its leading ID. Its prose can cross-reference other rows.
const questions = ids(open.replace(/^- \*\*TODO\(verify\) ([A-Z]+\d+[a-z]?)\b.*$/gm, "$1"));
const audit = readFileSync(new URL("../docs/TODO-VERIFY.md", import.meta.url), "utf8");
const rows = new Set<string>();
const built = new Set<string>();
// RULES also labels individual entries, e.g. "AER29; built 16-21".
for (const [label] of open.matchAll(/\b[A-Z]+\d+[a-z]?[;,:]? built\b/gi)) {
  for (const id of ids(label)) built.add(id);
}
for (const line of audit.split("\n")) {
  // The Victory heading groups implemented ranges before its pending list.
  if (line.startsWith("### Victory,")) {
    for (const id of ids(line.split("; not built:")[0] ?? "")) built.add(id);
  }
  const row = line.match(/^\|\s*([A-Z]+\d+[a-z]?)\s*(?:\(as built\)\s*)?\|/);
  const bullet = line.match(/^(?:- )?\*\*TODO\(verify\) ([A-Z]+\d+[a-z]?)\b/);
  const id = row?.[1] ?? bullet?.[1];
  if (!id) continue;
  rows.add(id);
  // Affirmative implementation notes, excluding "not built", "rebuilt"
  // and references to units built during a turn.
  if (/(?<!not )(?<!nothing )\bbuilt(?:[:).]|\s*\|| (?:as|in|from|only|for|one|unwired|16-|\(ticket))/i.test(line)) {
    built.add(id);
  }
}

it("lists source markers in RULES Open questions", () => {
  expect(markers.size).toBeGreaterThan(0);
  expect([...markers].filter((id) => !questions.has(id)).sort()).toEqual([]);
});

it("lists source markers in TODO-VERIFY rows", () => {
  expect([...markers].filter((id) => !rows.has(id)).sort()).toEqual([]);
});

it("ties built audit rows to source lines", () => {
  expect(built.size).toBeGreaterThan(0);
  const missing = [...built].filter((id) => {
    if (plainCitations.has(id)) return !citations.has(id);
    const name = implementations.get(id);
    return name ? !citations.has(name) : !markers.has(id);
  });
  expect(missing.sort()).toEqual([]);
});
