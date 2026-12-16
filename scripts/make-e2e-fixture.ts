import { writeFileSync } from "node:fs";
import { chooseAction } from "../src/ai";
import { withoutRussianRebuilds } from "../tests/helpers-surrender";
import { runGame } from "./selfplay/runner";
import { SCENARIO_1939 } from "../src/data/scenario-1939";
import { SCENARIO_1942 } from "../src/data/scenario-1942";
import { applyAction, legalActions, moveOnAction, type Action } from "../src/engine/actions";
import type { GameState } from "../src/engine/types";
import { surrenderAsking } from "../src/engine/soviet-record";
import { surrenderShortfall } from "../src/engine/soviet-surrender";
import { MAP } from "../src/data/map";
import { winterAsking, winterInForce } from "../src/engine/winter-record";
import { computerAct } from "../src/ui/computerPlay";
import { newSession, computerSetup, run, setupView } from "../src/ui/session";
import { fillRest, finishOwner } from "../src/ui/sessionActions";

/** Run with vite-node scripts/make-e2e-fixture.ts. The browser loader has no hash field,
 * so the freshness test uses these same recordings in memory (#359). */
function axisAt7h() {
  const SEED = 4;
  // Match sessionFromRecord (spec 09 AER116) so manual fleet and air steps are absent.
  const s = newSession(SCENARIO_1939, "allies", SEED, false);
  s.record = [];
  computerSetup(s);
  for (let i = 0; i < 20 && s.state.phase === "setup"; i++) {
    fillRest(s);
    const v = setupView(s);
    if (v) finishOwner(s, v.owner);
  }
  const at7h = () => s.state.position?.part === "player-turn" && s.state.position.step === "7h" && s.state.activeSide === "axis";
  for (let i = 0; i < 400 && !at7h(); i++) {
    // attack.spec.ts and cards.spec.ts exercise advances from these two hexes.
    // Fix the approach to Warsaw and Krakow before the computer moves the other stacks.
    if (s.state.position?.part === "player-turn" && s.state.position.step === "6f" && !s.record.some(a => a.type === "MOVE")) {
      if (!run(s,
        { type: "MOVE", side: "axis", units: ["u96", "u97"], path: ["K36", "L35"] },
        { type: "MOVE", side: "axis", units: ["u94", "u95"], path: ["P32"] },
      )) throw new Error(s.toast);
    }
    if (!computerAct(s).ok) throw new Error(s.toast);
  }
  if (!at7h()) throw new Error("did not reach 7h");
  return { scenario: SCENARIO_1939.id, seed: SEED, actions: s.record };
}

// Spec 14, ticket 14-4. Play just Fall 1939 for the result card.
function ended1939() {
  const scenario = { ...SCENARIO_1939, end: SCENARIO_1939.start };
  const game = runGame({ scenario: "1939", seed: 4, turns: "end" }, { scenario });
  if (!game.final.result) throw new Error("the short game did not end with a result");
  return { scenario: scenario.id, seed: 4, end: scenario.end, actions: game.actions };
}

// Pin the seeds and openings for the browser tests. Fail if a situation disappears instead
// of silently switching games. Only play the turns needed to reach each card.
function cutAt(scenario: "1939" | "1942", seed: number, turns: number, stop: (st: GameState) => boolean, declarationYear?: number) {
  // Fixture openings only. Since 15-14-2 the computer spends its reserve on multiple
  // minor wars. Declare only on the USSR for the winter and surrender cards (spec 14 R7/R10).
  const choose: typeof chooseAction = (ctx, st, cfg) => {
    if (declarationYear && st.year >= declarationYear && st.activeSide === "axis" && st.position?.part === "player-turn" && st.position.step === "1") {
      const action = legalActions(ctx, st).find(a => a.type === "DECLARE_WAR" && a.by === "germany" && a.on === "ussr") ?? moveOnAction(st)[0];
      if (action) return { action, why: "Fixture opening" };
    }
    // Spec 17, ticket 17-1. Keep returned Russian counters out of construction and transfers.
    return chooseAction(ctx, withoutRussianRebuilds(st), cfg);
  };
  const game = runGame({ scenario, seed, turns, verify: false }, declarationYear ? { choose } : {});
  let state = game.initial;
  const actions: Action[] = [];
  for (const action of game.actions) {
    const res = applyAction(game.ctx, state, action);
    if (!res.ok) throw new Error(`action ${actions.length} refused: ${res.error}`);
    state = res.state;
    actions.push(action);
    if (stop(state)) return { scenario, seed, actions };
  }
  throw new Error(`${scenario} seed ${seed} did not reach the fixture position`);
}

const ctx = { map: MAP, scenario: SCENARIO_1939 };

// Spec 14, tickets 14-15 and 14-16. The warning must survive at least one factor.
function surrenderBuild() {
  let shortfall = 0;
  const { scenario, seed, actions } = cutAt("1939", 3, 12, st => {
    if (st.position?.part !== "player-turn" || st.position.step !== "8b" || st.activeSide !== "allies") return false;
    shortfall = surrenderShortfall(ctx, st) ?? 0;
    return shortfall > 1;
  }, 1939);
  return { scenario, seed, shortfall, actions };
}

// Spec 15 R15, ticket 15-18. Belgium alone can both move and attack.
function belgiumTurn(st: GameState) {
  if (st.position?.part !== "player-turn" || st.position.step !== "4" || st.activeSide !== "allies") return false;
  const legal = legalActions(ctx, st);
  const owners = new Set(legal.flatMap(a => a.type === "MOVE" || a.type === "ATTACK" ? a.units.map(u => st.units[u]!.owner) : []));
  return legal.some(a => a.type === "MOVE") && legal.some(a => a.type === "ATTACK") && owners.size === 1 && owners.has("belgium");
}

export const recordings = {
  "axis-at-7h": axisAt7h,
  "ended-1939": ended1939,
  // Spec 14, ticket 14-13. The winter decision and the first player turn with winter in force.
  "winter-question": () => cutAt("1939", 2, 10, winterAsking),
  "winter-started": () => cutAt("1939", 10, 6, st =>
    st.activeSide === "axis" && winterInForce(st) && st.position?.part === "player-turn" &&
    st.position.step === "1" && st.winter?.roll?.mayPostpone === false, 1940),
  "surrender-question": () => cutAt("1939", 3, 12, surrenderAsking, 1939),
  "surrender-build": surrenderBuild,
  // Spec 14, ticket 14-18. The Allied transfer card at step 8a.
  "siberian-card": () => cutAt("1942", 1, 1, st =>
    st.position?.part === "player-turn" && st.position.step === "8a" && st.activeSide === "allies" &&
    legalActions({ map: MAP, scenario: SCENARIO_1942 }, st).some(a => a.type === "SIBERIAN_TRANSFER")),
  "minor-step4": () => cutAt("1939", 11, 4, belgiumTurn),
};

if (!process.env.VITEST) {
  for (const [name, make] of Object.entries(recordings)) {
    const record = make();
    console.log(name, "seed", record.seed, "actions", record.actions.length);
    writeFileSync(`tests/e2e/fixtures/${name}.json`, JSON.stringify(record));
  }
}
