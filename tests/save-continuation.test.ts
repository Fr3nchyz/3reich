import { expect, it } from "vitest";
import { chooseAction } from "../src/ai";
import { createMemory, exportMemory, importMemory } from "../src/ai/memory";
import { autoSetup } from "../src/engine/autosetup";
import type { GameState } from "../src/engine/types";
import type { JsonObject } from "../src/save/format";
import { fingerprint } from "../src/save/fingerprint";
import { restore } from "../src/save/restore";
import { SCENARIOS, SCENARIO_KEYS } from "../scripts/selfplay/scenarios";
import { sessionSave } from "../src/ui/saveFile";
import { newSession, run } from "../src/ui/session";

// Spec 11 B/I, AER54: sessionSave and replay hash JSON snapshots. Live optional fields can be undefined.
function snapshotHash(state: GameState): string {
  return fingerprint(JSON.parse(JSON.stringify(state)) as JsonObject);
}

it.each(SCENARIO_KEYS)("spec 11 Part I/E5: %s restored position continues with identical state hash", async key => {
  const session = newSession(SCENARIOS[key], "axis", 1, false);
  expect(run(session, ...autoSetup(session.ctx, session.state))).toBe(true);
  const memory = createMemory();
  for (let i = 0; i < 15; i++) {
    const choice = chooseAction(session.ctx, session.state, { seed: 1, memory });
    if (!choice) throw Error("Short game unexpectedly stopped");
    expect(run(session, choice.action)).toBe(true);
  }
  // Spec 11 B/E5: helper memory round trip is separate; AER53 envelope omits policy counters.
  const restoredMemory = importMemory(JSON.parse(JSON.stringify(exportMemory(memory))));
  const source = JSON.stringify(sessionSave(session, "test", { kind: "new" }, new Date(0)));
  const opened = await restore(source, session.ctx, { now: () => 0, yield: async () => {},
    cancelled: () => false, validateSnapshot: () => undefined });
  if (opened.kind !== "opened") throw Error(opened.message);
  expect(opened.via).toBe("replay");
  expect(opened.state).toEqual(session.state);
  const resumed = newSession(SCENARIOS[key], "axis", 1, false);
  resumed.state = opened.state;
  for (let i = 0; i < 200; i++) {
    const before = chooseAction(session.ctx, session.state, { seed: 1, memory });
    const after = chooseAction(resumed.ctx, resumed.state, { seed: 1, memory: restoredMemory });
    expect(after).toEqual(before);
    if (!before || !after) throw Error(`Continuation stopped after ${i} actions`);
    expect(run(session, before.action)).toBe(true);
    expect(run(resumed, after.action)).toBe(true);
    expect(resumed.state).toEqual(session.state);
    expect(snapshotHash(resumed.state)).toBe(snapshotHash(session.state));
  }
  expect(resumed.state).toEqual(session.state);
});

// Spec 11 B/I, TODO(verify) AER53: sessionSave omits ai. SaveFile.ai uses records,
// while importMemory needs entry arrays plus quietSince and stallTurn (E5).
it.todo("spec 11 B/I AER53: continuation imports all policy memory from the restored save envelope");
