import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  useUsernameAvailability,
  type UsernameStatus,
} from "./useUsernameAvailability";

const checkUsername = vi.fn();

vi.mock("@/shared/api", () => ({}));
Object.defineProperty(window, "airElectron", {
  configurable: true,
  value: {
    supabaseAuth: {
      checkUsername: (...args: unknown[]) => checkUsername(...args),
    },
  },
});

let container: HTMLDivElement;
let root: Root;
let seen: UsernameStatus = "idle";

function Probe({ username, enabled }: { username: string; enabled: boolean }) {
  seen = useUsernameAvailability(username, enabled);
  return null;
}

async function render(username: string, enabled = true) {
  await act(async () => {
    root.render(<Probe username={username} enabled={enabled} />);
  });
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

function answer(taken: boolean, username: string) {
  checkUsername.mockResolvedValue({ ok: true, taken, username });
}

beforeEach(() => {
  vi.useFakeTimers();
  checkUsername.mockReset();
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

describe("useUsernameAvailability", () => {
  it("stays idle for usernames the server would reject or when disabled", async () => {
    await render("ab");
    const short = seen;
    await render("carol_sound", false);
    await settle();
    expect([short, seen, checkUsername.mock.calls.length]).toEqual([
      "idle",
      "idle",
      0,
    ]);
  });

  it("reports a taken username after the pause", async () => {
    answer(true, "carol");
    await render("carol");
    const checking = seen;
    await settle();
    expect([checking, checkUsername.mock.calls.length, seen]).toEqual([
      "checking",
      1,
      "taken",
    ]);
  });

  it("reports a free username", async () => {
    answer(false, "carol");
    await render("carol");
    await settle();
    expect(seen).toBe("available");
  });

  it("only checks the last value typed", async () => {
    answer(false, "carol_s");
    for (const partial of ["car", "caro", "carol_s"]) await render(partial);
    await settle();
    expect([
      checkUsername.mock.calls.length,
      checkUsername.mock.calls[0][0],
    ]).toEqual([1, "carol_s"]);
  });

  it("falls back to idle when the check fails so the server still decides", async () => {
    checkUsername.mockRejectedValue(new Error("404"));
    await render("carol");
    await settle();
    expect(seen).toBe("idle");
  });
});
