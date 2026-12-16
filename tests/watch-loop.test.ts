import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCENARIO_1939 } from "../src/data/scenario-1939";
import { pause, speedDelay } from "../src/ui/watchController";
import { createWatchLoop } from "../src/ui/watchLoop";
import { newWatchSession, takeOver } from "../src/ui/watchPlay";

const fresh = () => newWatchSession(SCENARIO_1939, 7, "slow", null);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("watch loop (spec 06)", () => {
  it("coalesces kicks and lets redraw schedule the next slice after one action", () => {
    const s = fresh();
    const counts: number[] = [];
    const loop = createWatchLoop(() => s, () => {
      counts.push(s.watch!.actions);
      loop.kick();
    });
    loop.kick();
    loop.kick();
    vi.advanceTimersByTime(speedDelay("slow") - 1);
    expect(s.watch!.actions).toBe(0);
    vi.advanceTimersByTime(1);
    expect(counts).toEqual([1]);
    vi.advanceTimersByTime(speedDelay("slow"));
    expect(counts).toEqual([1, 2]);
    loop.reset();
  });

  it("cancels a pending slice and starts a full delay on the next kick", () => {
    const s = fresh();
    const redraw = vi.fn();
    const loop = createWatchLoop(() => s, redraw);
    loop.kick();
    vi.advanceTimersByTime(1);
    loop.reset();
    loop.kick();
    vi.advanceTimersByTime(speedDelay("slow") - 1);
    expect(redraw).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it("schedules nothing while paused or after takeover", () => {
    const s = fresh();
    const redraw = vi.fn();
    const loop = createWatchLoop(() => s, redraw);
    s.watch = pause(s.watch!);
    loop.kick();
    takeOver(s, "axis");
    loop.kick();
    vi.runAllTimers();
    expect(redraw).not.toHaveBeenCalled();
  });
});
