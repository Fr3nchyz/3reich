import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/ai/choose";
import { applyAction, legalActions, type Action } from "../src/engine/actions";
import type { GameContext } from "../src/engine/context";
import type { MapHex } from "../src/engine/map";
import { srOf } from "../src/engine/sr-record";
import { settle } from "../src/engine/turn";
import type { Unit } from "../src/engine/types";
import { board, counter } from "./board";
import { CTX } from "./helpers";

// Spec 16 R18–20, R23 (Ref 11.72, 20.1, 20.2): exercise the public step 9e action path.
const at9e = (...units: Unit[]) => board(units, undefined, {
  activeSide: "axis", position: { part: "player-turn", turn: 1, step: "9e" },
});
const move = (to: string, ...units: string[]): Extract<Action, { type: "SR_UNITS" }> =>
  ({ type: "SR_UNITS", side: "axis", units, to });

// R23: two eight-hex water legs with a single relay city.
function corridor() {
  const hexes: Record<string, MapHex> = {};
  for (let i = 1; i <= 17; i++) {
    const city = [1, 9, 17].includes(i);
    hexes[`A${i}`] = {
      id: `A${i}`, front: "western", sea: true, land: city ? "plain" : null,
      features: city ? ["city"] : [], ...(city ? { country: "germany" } : {}),
    };
  }
  const ctx: GameContext = { ...CTX, map: { hexes, hexsides: {} } };
  const state = at9e(counter("plane", "germany", "air", 5, "A1"));
  return { ctx, state, hexes };
}

describe("air SR_UNITS at 9e (spec 16 R23)", () => {
  it("R23, C5: waits for a plane alone, offers both hops and lets the computer end the step", () => {
    const { ctx, state } = corridor();
    expect(settle(ctx, state).state).toBe(state);
    const end = { type: "END_STEP", side: "axis", step: "9e" };
    const legal = legalActions(ctx, state);
    expect(legal.filter(a => a.type === "SR_UNITS")).toEqual([move("A17", "plane"), move("A9", "plane")]);
    expect(legal).toContainEqual(end);
    expect(chooseAction(ctx, state, { seed: 1 })?.action).toEqual(end);
    const result = applyAction(ctx, state, move("A17", "plane"));
    expect(result).toMatchObject({ ok: true, state: { units: { plane: { at: "A17" } } } });
    expect(state.units.plane!.at).toBe("A1");
  });

  it.each(["A9", "A17"])("R23 / AER32: requires whole-counter room at %s", at => {
    const { ctx, state } = corridor();
    state.units.other = counter("other", "germany", "air", 1, at);
    const action = move("A17", "plane");
    expect(legalActions(ctx, state)).not.toContainEqual(action);
    expect(applyAction(ctx, state, action)).toMatchObject({
      ok: false, error: expect.stringMatching(at === "A9" ? /base chain/ : /capacity/),
    });
  });

  it("R23 / AER32: crosses neutral coastal water but refuses neutral inland", () => {
    for (const sea of [true, false]) {
      const { ctx, state, hexes } = corridor();
      hexes.A5 = { ...hexes.A5!, land: "plain", country: "spain", sea };
      const result = applyAction(ctx, state, move("A17", "plane"));
      expect(result).toMatchObject(sea ? { ok: true } : { ok: false, error: expect.stringMatching(/base chain/) });
    }
  });

  it("R22–23 / AER29: airbases cannot fly or use a ground escort", () => {
    const { ctx, state } = corridor();
    state.units.plane = counter("plane", "germany", "airbase", 0, "A1");
    const action = move("A9", "plane");
    expect(legalActions(ctx, state)).not.toContainEqual(action);
    expect(applyAction(ctx, state, action)).toMatchObject({ ok: false, error: expect.stringMatching(/escort over water/) });
    expect(applyAction(ctx, state, { ...action, escort: "fleet" })).toMatchObject({
      ok: false, error: expect.stringMatching(/Sea Escort.*ground/),
    });
  });

  it("R18–20, R23 / AER32: clears excess first, then moves the airbase over land and reports both costs", () => {
    const state = at9e(counter("base", "germany", "airbase", 0, "Q27"),
      counter("stay", "germany", "air", 5, "Q27"), counter("go", "germany", "air", 5, "Q27"));
    const base = move("L31", "base");
    expect(applyAction(CTX, state, base)).toMatchObject({ ok: false, error: expect.stringMatching(/excess/) });
    expect(applyAction(CTX, state, move("L31", "go", "base"))).toMatchObject({ ok: false, error: expect.stringMatching(/alone/) });
    const first = applyAction(CTX, state, move("L31", "go"));
    if (!first.ok) throw Error(first.error);
    const event = { type: "UNITS_REDEPLOYED", nation: "germany", from: "Q27", to: "L31" };
    expect(first.events).toContainEqual({ ...event, units: ["go"], left: 8 });
    expect(applyAction(CTX, first.state, move("Q27", "go"))).toMatchObject({ ok: false, error: expect.stringMatching(/already redeployed/) });
    expect(legalActions(CTX, first.state)).toContainEqual(base);
    const second = applyAction(CTX, first.state, base);
    if (!second.ok) throw Error(second.error);
    expect(second.events).toContainEqual({ ...event, units: ["base"], left: 7 });
    expect(second.state.units).toMatchObject({ stay: { at: "Q27" }, go: { at: "L31" }, base: { at: "L31" } });
    expect(srOf(second.state)).toMatchObject({ used: { germany: 2 }, moved: ["go", "base"] });
  });

  it("R18, R23: an exhausted national allowance blocks listing and application", () => {
    const { ctx, state } = corridor();
    state.sr = { ...srOf(state), used: { germany: 9 } };
    expect(legalActions(ctx, state).filter(a => a.type === "SR_UNITS")).toEqual([]);
    expect(applyAction(ctx, state, move("A9", "plane"))).toMatchObject({ ok: false, error: expect.stringMatching(/germany has 0/) });
  });
});
