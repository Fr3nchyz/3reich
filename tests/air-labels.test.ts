import { describe, expect, it } from "vitest";
import type { Unit } from "../src/engine/types";
import { baseRow, nextTickPlanes, planesRow, splitButton } from "../src/ui/airMoveText";
import { captureMovementText, movesOnCapture } from "../src/ui/captureText";

describe("change-base labels (spec 09 D1)", () => {
  it("shows remaining availability only when some planes have moved", () => {
    expect(planesRow(1, 1)).toBe("1 plane");
    expect(planesRow(3, 1)).toBe("3 planes, 1 can still change base");
    expect(planesRow(2, 0)).toBe("2 planes, 0 can still change base");
  });

  it("distinguishes distance from room and preserves the order of split factors", () => {
    expect(baseRow(1, 3)).toBe("1 hex, room for 3 air factors");
    expect(baseRow(2, 1)).toBe("2 hexes, room for 1 air factor");
    expect(splitButton([2, 1, 2])).toBe("2 + 1 + 2");
  });

  it("prompts for a selection before directing the player to a base", () => {
    expect(nextTickPlanes(0)).toContain("tick at least one plane");
    expect(nextTickPlanes(1)).toContain("move the plane there");
    expect(nextTickPlanes(2)).toContain("move the planes there");
  });
});

describe("capture preview (spec 07, spec 09 R9/R2 and spec 12 R9)", () => {
  const unit = (type: Unit["type"]): Unit => ({ type, id: type, at: "K21", strength: 1, owner: "britain" });

  it("flags planes, bases and fleets for displacement and leaves ground units out", () => {
    const stack = [unit("air"), unit("airbase"), unit("fleet"), unit("infantry")];
    expect(stack.map(movesOnCapture)).toEqual([true, true, true, false]);
    expect(captureMovementText([unit("infantry")])).toBe("");
  });

  it("pairs each kind with its own destination and loss warning in a mixed stack", () => {
    const text = captureMovementText([unit("fleet"), unit("airbase"), unit("air")]);
    expect(text).toContain("British air must leave for the nearest usable friendly base within 8 hexes with room, or be lost");
    expect(text).toContain("British airbase must return to their owner's Capital, or be lost");
    expect(text).toContain("British fleet must leave for the nearest friendly port with room, or be lost");
  });
});
