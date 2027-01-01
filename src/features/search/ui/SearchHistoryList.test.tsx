import React, { act } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRoot } from "react-dom/client";
import { SearchHistoryList } from "./SearchHistoryList";
import { useSearchHistoryStore } from "../store/searchHistoryStore";

vi.mock("@/features/player/ui/SongCardWithMenu", () => ({
  default: ({ title, icon }: { title: string; icon?: React.ReactNode }) => (
    <div data-title={title}>{icon}</div>
  ),
}));

vi.mock("@/languages", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function mountHistory() {
  const mountPoint = document.createElement("div");
  document.body.appendChild(mountPoint);
  const noop = vi.fn();
  await act(async () => {
    createRoot(mountPoint).render(
      <SearchHistoryList
        onSelectQuery={noop}
        onPlayTrack={noop}
        onNavigateItem={noop}
      />,
    );
  });
  return mountPoint;
}

const seedProfile = (id: string, entry: Record<string, unknown>) => {
  useSearchHistoryStore.getState().addItem({
    id,
    type: "profile",
    ...entry,
  } as never);
};

describe("SearchHistoryList profiles", () => {
  beforeEach(() => {
    useSearchHistoryStore.getState().clearHistory();
  });

  it("shows the first letter of the name for a profile without an avatar", async () => {
    seedProfile("u1", {
      title: "Vovka",
      subtitle: "@yapper",
      coverUrl: "",
      itemData: { username: "yapper", displayName: "Vovka" },
    });

    const host = await mountHistory();

    expect(host.querySelector('[data-title="Vovka"]')!.textContent).toBe("V");
  });

  it("skips the at sign for a saved entry that only has a handle title", async () => {
    seedProfile("u2", { title: "@yapper" });

    const host = await mountHistory();

    expect(host.querySelector('[data-title="@yapper"]')!.textContent).toBe("Y");
  });

  it("shows the avatar image when the profile has one", async () => {
    seedProfile("u3", {
      title: "Anh",
      coverUrl: "https://example.test/a.png",
      itemData: { username: "justin", displayName: "Anh" },
    });

    const host = await mountHistory();

    expect(host.querySelector("img")!.getAttribute("src")).toBe(
      "https://example.test/a.png",
    );
  });
});
