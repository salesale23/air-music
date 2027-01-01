import { describe, expect, it } from "vitest";
import { LineFocus } from "./lineFocus";

// the clock's own timings, mirrored here so the test reads in wall-clock ms
const IN_MS = 520;
const OUT_MS = 420;
const START = 1000;
const FOCUS_ACTIVE = 1;
const FOCUS_IDLE = 0;
const near = (actual: number, expected: number, tolerance = 0.01) => {
  expect(Math.abs(actual - expected)).toBeLessThan(tolerance);
};

describe("LineFocus", () => {
  it("shows the first active line at once", () => {
    const focus = new LineFocus();
    focus.setActive(3, START);
    expect(focus.value(3, START)).toBe(FOCUS_ACTIVE);
    expect(focus.isAnimating(START)).toBe(false);
  });

  it("tweens the new line in and the old one out on a hand-over", () => {
    const focus = new LineFocus();
    focus.setActive(1, START);
    focus.setActive(2, START);
    expect(focus.value(2, START)).toBe(FOCUS_IDLE);
    expect(focus.value(1, START)).toBe(FOCUS_ACTIVE);
    const midway = START + IN_MS / 2;
    const incoming = focus.value(2, midway);
    const outgoing = focus.value(1, midway);
    expect(incoming).toBeGreaterThan(0.5);
    expect(incoming).toBeLessThan(1);
    expect(outgoing).toBeLessThan(0.5);
    expect(outgoing).toBeGreaterThan(0);
    expect(focus.isAnimating(midway)).toBe(true);
    expect(focus.value(2, START + IN_MS)).toBe(FOCUS_ACTIVE);
    expect(focus.value(1, START + OUT_MS)).toBe(FOCUS_IDLE);
    expect(focus.isAnimating(START + IN_MS)).toBe(false);
  });

  it("eases fast at the start and settles softly", () => {
    const focus = new LineFocus();
    focus.setActive(1, START);
    focus.setActive(2, START);
    const tenth = focus.value(2, START + IN_MS * 0.1);
    expect(tenth).toBeGreaterThan(0.2);
    expect(tenth).toBeLessThan(0.75);
  });

  it("retargets from the current value when the active line moves again", () => {
    const focus = new LineFocus();
    focus.setActive(1, START);
    focus.setActive(2, START);
    const switchAt = START + IN_MS / 2;
    const partial = focus.value(2, switchAt);
    focus.setActive(3, switchAt);
    near(focus.value(2, switchAt), partial);
    expect(focus.value(3, switchAt)).toBe(FOCUS_IDLE);
    expect(focus.value(2, switchAt + OUT_MS)).toBe(FOCUS_IDLE);
    expect(focus.value(3, switchAt + IN_MS)).toBe(FOCUS_ACTIVE);
  });

  it("switches instantly in calm mode and snapping to calm", () => {
    const focus = new LineFocus();
    focus.setCalm(true);
    focus.setActive(1, START);
    focus.setActive(2, START);
    expect(focus.value(1, START)).toBe(FOCUS_IDLE);
    expect(focus.value(2, START)).toBe(FOCUS_ACTIVE);
    expect(focus.isAnimating(START)).toBe(false);

    const animating = new LineFocus();
    animating.setActive(1, START);
    animating.setActive(2, START);
    animating.setCalm(true);
    expect(animating.value(1, START)).toBe(FOCUS_IDLE);
    expect(animating.value(2, START)).toBe(FOCUS_ACTIVE);
    expect(animating.isAnimating(START)).toBe(false);
  });

  it("returns to instant hand-over after a reset", () => {
    const focus = new LineFocus();
    focus.setActive(4, START);
    focus.reset();
    focus.setActive(5, START + 100);
    expect(focus.value(4, START + 100)).toBe(FOCUS_IDLE);
    expect(focus.value(5, START + 100)).toBe(FOCUS_ACTIVE);
    expect(focus.isAnimating(START + 100)).toBe(false);
  });

  it("drops finished fade-outs in settle and keeps the active line", () => {
    const focus = new LineFocus();
    focus.setActive(1, START);
    focus.setActive(2, START);
    focus.settle(START + IN_MS);
    expect(focus.value(2, START + IN_MS)).toBe(FOCUS_ACTIVE);
    expect(focus.isAnimating(START + IN_MS)).toBe(false);
    focus.settle(START + IN_MS + OUT_MS);
    expect(focus.value(1, START + IN_MS + OUT_MS)).toBe(FOCUS_IDLE);
  });

  it("fades the last line out when it stops being sung", () => {
    const focus = new LineFocus();
    focus.setActive(2, START);
    focus.setActive(null, START);
    expect(focus.value(2, START)).toBe(FOCUS_ACTIVE);
    expect(focus.isAnimating(START)).toBe(true);
    expect(focus.value(2, START + OUT_MS)).toBe(FOCUS_IDLE);
    expect(focus.isAnimating(START + OUT_MS)).toBe(false);
  });
});
