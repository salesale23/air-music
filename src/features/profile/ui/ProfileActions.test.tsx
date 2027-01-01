import React from "react";
import { act } from "react";
import {
  afterEach,
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import { createRoot as makeRoot, type Root } from "react-dom/client";
import { ProfileActions as Actions } from "./ProfileActions";
import type {
  ProfileFriends as FriendSummary,
  ProfileFriendship as Friendship,
} from "../model/types";

const flags = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
flags.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    locale: "en",
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.values(values).join(",")}` : key,
  }),
}));

const FRIEND_LIST: FriendSummary = { count: 12, preview: [] };
const SOCIALS = { discord: "@v0rt1s" };
const noop = () => undefined;

type ActionsProps = Parameters<typeof Actions>[0];

function buttonByLabel(scope: ParentNode, label: string) {
  return scope.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  );
}

function buttonWithText(scope: ParentNode, text: string) {
  return [...scope.querySelectorAll("button")].find((element) =>
    element.textContent?.includes(text),
  );
}

function paint(root: Root, props: ActionsProps) {
  act(() => root.render(<Actions {...props} />));
}

suite("ProfileActions", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = makeRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const find = (label: string) => buttonByLabel(host, label);
  const hasLabel = (label: string) => find(label)?.textContent === label;
  const render = (props: ActionsProps) => paint(root, props);

  scenario(
    "keeps full labels on two rows when the profile has no friends",
    () => {
      render({ links: SOCIALS, onShare: noop, onEdit: noop });
      check(host.querySelectorAll(".flex-nowrap")).toHaveLength(2);
      check(hasLabel("profile.share")).toBe(true);
      check(hasLabel("profile.edit_profile")).toBe(true);
    },
  );

  scenario(
    "collapses share and edit to icons next to the discord handle",
    () => {
      render({
        links: SOCIALS,
        friends: FRIEND_LIST,
        onShare: noop,
        onEdit: noop,
      });
      check(host.querySelectorAll(".flex-nowrap")).toHaveLength(1);
      check(hasLabel("profile.share")).toBe(false);
      check(hasLabel("profile.edit_profile")).toBe(false);
      check(host.textContent).toContain("@v0rt1s");
    },
  );

  scenario(
    "keeps share labelled when nothing else in the row is full size",
    () => {
      render({ friends: FRIEND_LIST, onShare: noop, onEdit: noop });
      check(hasLabel("profile.share")).toBe(true);
      check(hasLabel("profile.edit_profile")).toBe(false);
    },
  );

  scenario("turns add friend into an icon only beside a discord handle", () => {
    const none: Friendship = { status: "none", onAdd: noop };
    render({
      links: SOCIALS,
      friends: FRIEND_LIST,
      onShare: noop,
      friendship: none,
    });
    check(hasLabel("profile.add_friend")).toBe(false);
    render({ friends: FRIEND_LIST, onShare: noop, friendship: none });
    check(hasLabel("profile.add_friend")).toBe(true);
    check(hasLabel("profile.share")).toBe(false);
  });

  scenario("runs the matching action for each friendship state", () => {
    const calls = {
      add: vi.fn(),
      cancel: vi.fn(),
      accept: vi.fn(),
      decline: vi.fn(),
    };
    const steps: [ActionsProps, string][] = [
      [
        { friendship: { status: "none", onAdd: calls.add } },
        "profile.add_friend",
      ],
      [
        { friendship: { status: "sent", onCancel: calls.cancel } },
        "profile.request_sent",
      ],
      [
        {
          friendship: {
            status: "received",
            onAccept: calls.accept,
            onDecline: calls.decline,
          },
        },
        "profile.request_accept",
      ],
    ];
    for (const [props, label] of steps) {
      render(props);
      act(() => find(label)?.click());
    }
    act(() => find("profile.request_decline")?.click());
    check(
      [calls.add, calls.cancel, calls.accept, calls.decline].map(
        (fn) => fn.mock.calls.length,
      ),
    ).toEqual([1, 1, 1, 1]);
  });

  scenario("names the friendship date and opens the remove menu", () => {
    const onRemove = vi.fn();
    const friendsEntry: Friendship = {
      status: "friends",
      since: "2026-11-21",
      onRemove,
    };
    render({
      friends: FRIEND_LIST,
      links: SOCIALS,
      friendship: friendsEntry,
    });
    const trigger = find("profile.friend_status");
    check(trigger?.title).toContain("profile.friend_since");
    act(() => trigger?.click());
    const remove = buttonWithText(document, "profile.friend_remove");
    check(remove).toBeTruthy();
    act(() => remove?.click());
    check(onRemove).toHaveBeenCalledTimes(1);
  });

  scenario(
    "copies the discord username without @ when the discord pill is clicked",
    async () => {
      const writeClipboard = vi.fn().mockResolvedValue(undefined);
      const descriptor = {
        value: { writeText: writeClipboard },
        configurable: true,
      };
      Object.defineProperty(navigator, "clipboard", descriptor);
      render({
        links: SOCIALS,
        friends: FRIEND_LIST,
        onShare: noop,
        onEdit: noop,
      });
      const pill = buttonWithText(host, "@v0rt1s");
      check(pill).toBeTruthy();
      act(() => pill?.click());
      check(writeClipboard).toHaveBeenCalledWith("v0rt1s");
    },
  );
});
