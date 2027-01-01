import { describe, expect, it } from "vitest";
import { interpretCheckMessage } from "./humanCheckStore";

describe("interpretCheckMessage", () => {
  it("accepts a token for the matching action", () => {
    expect(
      interpretCheckMessage(
        { action: "login", type: "token", token: "abc" },
        "login",
      ),
    ).toEqual({ kind: "solve", token: "abc" });
  });

  it("ignores messages for another action or with an empty token", () => {
    expect(
      interpretCheckMessage(
        { action: "signup", type: "token", token: "abc" },
        "login",
      ),
    ).toBeNull();
    expect(
      interpretCheckMessage(
        { action: "login", type: "token", token: "" },
        "login",
      ),
    ).toBeNull();
  });

  it("maps failure types to phases and ignores unknown ones", () => {
    expect(
      interpretCheckMessage({ action: "login", type: "expired" }, "login"),
    ).toEqual({
      kind: "phase",
      phase: "expired",
    });
    expect(
      interpretCheckMessage({ action: "login", type: "error" }, "login"),
    ).toEqual({
      kind: "phase",
      phase: "error",
    });
    expect(
      interpretCheckMessage({ action: "login", type: "other" }, "login"),
    ).toBeNull();
    expect(interpretCheckMessage(null, "login")).toBeNull();
  });
});
