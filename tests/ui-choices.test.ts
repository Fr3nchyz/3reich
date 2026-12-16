import { expect, it } from "vitest";
import { autoSetupOwner } from "../src/engine/autosetup";
import { SCENARIO_1939 } from "../src/data/scenario-1939";
import { turnKey } from "../src/engine/combat-record";
import { sideOfOwner } from "../src/engine/setup";
import { whyNotAttack } from "../src/ui/attackWhy";
import { newChoice, withTicks } from "../src/ui/moveDraft";
import { createSession, run, setupView, specKey } from "../src/ui/session";
import { setMode } from "../src/ui/sessionActions";
import { setupPanel } from "../src/ui/setupView";
import { newWatchSession, takeOver } from "../src/ui/watchPlay";

it("marks the chosen counter and enables undo, removal and completion after placement", () => {
  const s = createSession(SCENARIO_1939, "axis", 1);
  const view = setupView(s)!;
  const before = setupPanel(s, view);
  expect(before).toContain(`data-spec="${specKey(view.spec!)}" aria-pressed="true"`);
  expect(before).toContain('data-mode="remove" aria-pressed="false" disabled');
  expect(before).toContain('id="undo" disabled');
  expect(before).toContain('id="done" disabled');

  const placements = autoSetupOwner(s.ctx, s.state).filter((a) => a.type !== "SETUP_DONE");
  expect(run(s, ...placements)).toBe(true);
  setMode(s, "remove");
  const after = setupPanel(s, setupView(s)!);
  expect(after).toMatch(/data-mode="remove" aria-pressed="true"\s*>/);
  expect(after).toMatch(/id="undo"\s*>/);
  expect(after).toMatch(/id="done"\s*>/);
  expect(after).toContain("Tap a hex that holds one of your counters");
});

it("copies move selections and clears one-shot focus without closing the destination list (spec 10)", () => {
  const { state } = newWatchSession(SCENARIO_1939, 7, "slow", null);
  const ids = ["a", "b"];
  const original = newChoice(state, "K21", ids, true);
  original.whereOpen = true;
  ids.pop();
  const revised = withTicks(original, ids);
  ids.pop();
  expect(original).toEqual({ hex: "K21", ticked: ["a", "b"], turn: turnKey(state), fresh: true, focus: true, whereOpen: true });
  expect(revised).toEqual({ ...original, ticked: ["a"], fresh: false, focus: false });
});

it("explains a blocked enemy attack only for the human to move (spec 07 A)", () => {
  const s = newWatchSession(SCENARIO_1939, 7, "slow", null);
  const units = Object.values(s.state.units);
  const side = s.state.activeSide;
  const enemy = units.find((u) => sideOfOwner(u.owner) !== side)!.at;
  const friendly = units.find((u) => sideOfOwner(u.owner) === side)!.at;
  expect(whyNotAttack(s, enemy)).toBeNull();
  takeOver(s, side === "axis" ? "allies" : "axis");
  expect(whyNotAttack(s, enemy)).toBeNull();
  takeOver(s, side);
  expect(whyNotAttack(s, friendly)).toBeNull();
  expect(whyNotAttack(s, enemy)).toBe("Attacks are made at step 7h.");
});
