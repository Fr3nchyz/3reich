import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { recordings } from "../scripts/make-e2e-fixture";
import { SCENARIOS, type ScenarioKey } from "../scripts/selfplay/scenarios";
import { MAP } from "../src/data/map";
import { replay } from "../src/engine/actions";
import { newGame } from "../src/engine/game";
import type { E2eLoad } from "../src/ui/e2eLoad";

const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const dir = "tests/e2e/fixtures";
const files = readdirSync(dir).filter(name => name.endsWith(".json"));

// #359: raw replay must work without the loader's compatibility repairs (spec 17 R7).
describe("browser recordings", () => {
  it("has one file per generator", () => {
    expect(files.sort()).toEqual(Object.keys(recordings).map(name => name + ".json").sort());
  });

  it.each(files)("replays %s from setup without refusing an action", file => {
    const record = JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) as Omit<E2eLoad, "side">;
    const base = SCENARIOS[record.scenario as ScenarioKey];
    const scenario = record.end ? { ...base, end: record.end } : base;
    replay({ map: MAP, scenario }, newGame(scenario, record.seed), record.actions);
  });

  // E2eLoad has no stored hash. Compare the serialized bytes, including metadata and whitespace.
  for (const [name, make] of Object.entries(recordings)) {
    it(`matches fresh ${name}.json byte for byte`, () => {
      const recorded = readFileSync(`${dir}/${name}.json`);
      const fresh = Buffer.from(JSON.stringify(make()));
      expect(digest(recorded)).toBe(digest(fresh));
      expect(recorded.equals(fresh)).toBe(true);
    }, 120_000);
  }
});
