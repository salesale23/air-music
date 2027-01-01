import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { ProfileAbout } from "./ProfileIdentity";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      if (key === "profile.no_bio") return "No bio yet";
      if (key === "profile.no_name") return "No name yet";
      return key;
    },
  }),
}));

const PERSON = { displayName: "Vlad", username: "vlad", avatarUrl: null };

type AboutProps = Parameters<typeof ProfileAbout>[0];

describe("ProfileAbout", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const show = (bio?: string | null) => {
    const props: AboutProps = { person: PERSON, bio };
    act(() => root.render(<ProfileAbout {...props} />));
  };

  it("renders nothing when bio is undefined", () => {
    show();
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when bio is null", () => {
    show(null);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when bio is empty or only whitespace", () => {
    show("   ");
    expect(container.firstChild).toBeNull();
  });

  it("renders bio text when bio is provided", () => {
    show("Lover of electronic music");
    const p = container.querySelector("p");
    expect(p).not.toBeNull();
    expect(p?.textContent).toBe("Lover of electronic music");
    expect(p?.className).toContain("text-text-secondary");
    expect(p?.className).toContain("select-text");
  });
});
