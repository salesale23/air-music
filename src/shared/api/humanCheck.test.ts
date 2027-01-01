import { afterEach, it, describe, expect, vi } from "vitest";
import * as human from "./humanCheck";

const {
  HumanCheckCancelledError: CancelledError,
  runHumanCheck: run,
  setHumanCheckPrompt: setPrompt,
} = human;

const LOGIN = "login";
const REGISTER = "register";
const OFF = "off";
const REQUIRED = "required";
const OPTIONAL = "optional";
const TOKEN = "token";

const SUITE = "human check";
const T_OFF = "asks nothing while the api has the check off";
const T_TOKEN = "hands the token from the panel to the request";
const T_OPTIONAL = "goes on without a token when an optional check is skipped";
const T_CLOSE = "stops the sign-in when a required check is closed";

describe(SUITE, () => {
  afterEach(() => {
    setPrompt(null);
  });

  it(T_OFF, async () => {
    const ask = vi.fn();
    setPrompt(ask);
    await expect(run(LOGIN, OFF)).resolves.toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
  });

  it(T_TOKEN, async () => {
    setPrompt(async () => TOKEN);
    await expect(run(REGISTER, REQUIRED)).resolves.toBe(TOKEN);
  });

  it(T_OPTIONAL, async () => {
    setPrompt(async () => null);
    await expect(run(LOGIN, OPTIONAL)).resolves.toBeUndefined();
  });

  it(T_CLOSE, async () => {
    setPrompt(async () => null);
    await expect(run(LOGIN, REQUIRED)).rejects.toBeInstanceOf(CancelledError);
  });
});
