import { it, expect, describe, beforeEach } from "vitest";
import * as anim from "./WindowAnimationContainer";

const store = anim.useWindowAnimationStore;
const IDLE = "idle";
const CLOSING = "closing";
const SUITE = "window animation reset";
const T_CLEARS =
  "clears the closing phase when the window comes back from the tray";
const T_IDLE = "reset is a no-op while idle";
const phase = () => store.getState().phase;

beforeEach(() => {
  store.setState({ phase: IDLE });
});

describe(SUITE, () => {
  it(T_CLEARS, () => {
    store.setState({ phase: CLOSING });
    store.getState().reset();
    expect(phase()).toBe(IDLE);
  });

  it(T_IDLE, () => {
    store.getState().reset();
    expect(phase()).toBe(IDLE);
  });
});
