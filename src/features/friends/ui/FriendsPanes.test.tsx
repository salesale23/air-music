import React, { act as flushAct } from "react";
import {
  afterEach,
  beforeEach,
  describe as suite,
  expect,
  it,
  vi,
} from "vitest";
import {
  createRoot as mountRoot,
  type Root as MountedRoot,
} from "react-dom/client";
import type {
  FriendEntry as Friend,
  RequestEntry as FriendRequest,
} from "../model/types";
import { PersonList as FriendsList } from "./PersonList";
import { FriendRow as PersonRow } from "./PersonRows";
import { RequestsPane as RequestsView } from "./RequestsPane";

type MotionProxyProps = Record<string, unknown> & {
  children?: React.ReactNode;
};

// @ts-expect-error - flag needed for act support in the browserless DOM
globalThis.IS_REACT_ACT_ENVIRONMENT = Boolean(1);

vi.mock("framer-motion", () => {
  const motion = new Proxy(
    {},
    {
      get:
        (_target, tagName: string) =>
        ({
          children,
          layout: _layout,
          layoutId: _layoutId,
          initial: _initial,
          animate: _animate,
          exit: _exit,
          transition: _motionTransition,
          ...restProps
        }: MotionProxyProps) =>
          React.createElement(tagName, restProps, children),
    },
  );
  return {
    MotionGlobalConfig: {
      skipAnimations: false,
    },
    AnimatePresence: (props: { children: React.ReactNode }) => props.children,
    motion,
  };
});

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    locale: "en",
    t: (messageKey: string, vars?: Record<string, string | number>) =>
      vars ? `${messageKey}:${Object.values(vars).join(",")}` : messageKey,
  }),
}));

const makePerson = (id: string) => ({ id, username: id, displayName: id });
const makeRequest = (id: string): FriendRequest => {
  const createdAt = "2026-11-20T00:00:00Z";
  return { user: makePerson(id), createdAt };
};
const makeFriend = (id: string): Friend => {
  const since = "2026-03-05T00:00:00Z";
  return { user: makePerson(id), since };
};

const ACTION_CASE = "runs the right action for each request button";
const EMPTY_CASE =
  "explains an empty requests tab and counts only pending incoming";
const FILTER_CASE = "filters friends as you type and says when nobody matches";
const PAGING_CASE =
  "asks the list for more while a search is open and pages remain";

suite("friends panes", function panesSuite() {
  let host: HTMLDivElement;
  let viewRoot: MountedRoot;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    viewRoot = mountRoot(host);
  });

  afterEach(() => {
    flushAct(() => viewRoot.unmount());
    host.remove();
  });

  const clickMatching = (matches: (el: HTMLButtonElement) => boolean) => {
    const target = [...host.querySelectorAll("button")].find(matches);
    expect(target).toBeTruthy();
    flushAct(() => target?.click());
  };

  it(ACTION_CASE, () => {
    const callbacks = {
      onAccept: vi.fn(),
      onDecline: vi.fn(),
      onCancel: vi.fn(),
      onRetry: vi.fn(),
    };
    flushAct(() =>
      viewRoot.render(
        <RequestsView
          incoming={[{ entry: makeRequest("greyrock"), accepted: false }]}
          outgoing={[makeRequest("lofi")]}
          status="ready"
          {...callbacks}
        />,
      ),
    );
    clickMatching((el) => el.textContent === "friends.accept");
    clickMatching((el) => el.getAttribute("aria-label") === "friends.decline");
    clickMatching((el) => el.textContent === "friends.cancel");
    expect(callbacks.onAccept).toHaveBeenCalledWith("greyrock");
    expect(callbacks.onDecline).toHaveBeenCalledWith("greyrock");
    expect(callbacks.onCancel).toHaveBeenCalledWith("lofi");
  });

  it(EMPTY_CASE, () => {
    const idle = vi.fn();
    const paneProps = {
      status: "ready" as const,
      onAccept: idle,
      onDecline: idle,
      onCancel: idle,
      onUndo: idle,
      onRetry: idle,
    };
    flushAct(() =>
      viewRoot.render(
        <RequestsView incoming={[]} outgoing={[]} {...paneProps} />,
      ),
    );
    expect(host.textContent).toContain("friends.empty_requests_title");
    flushAct(() =>
      viewRoot.render(
        <RequestsView
          incoming={[
            { entry: makeRequest("a"), accepted: false },
            { entry: makeRequest("b"), accepted: true },
          ]}
          outgoing={[]}
          {...paneProps}
        />,
      ),
    );
    expect(host.textContent).toContain("friends.section_incoming1");
  });

  it(FILTER_CASE, () => {
    const friendEntries = [
      makeFriend("madk1d"),
      makeFriend("anna"),
      makeFriend("greyrock"),
    ];
    flushAct(() =>
      viewRoot.render(
        <FriendsList
          items={friendEntries}
          personOf={(record) => record.user}
          renderRow={(record) => (
            <PersonRow key={record.user.id} entry={record} onRemove={vi.fn()} />
          )}
          status="ready"
          hasMore={false}
          onLoadMore={vi.fn()}
          onRetry={vi.fn()}
          emptyTitle="empty"
          emptyText="text"
        />,
      ),
    );
    const searchInput = host.querySelector("input") as HTMLInputElement;
    const enterText = (text: string) =>
      flushAct(() => {
        const inputCtor = HTMLInputElement;
        const valueSetter = Object.getOwnPropertyDescriptor(
          inputCtor.prototype,
          "value",
        )?.set;
        valueSetter?.call(searchInput, text);
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
    expect(host.textContent).toContain("madk1d");
    enterText("ann");
    expect(host.textContent).toContain("anna");
    expect(host.textContent).not.toContain("madk1d");
    enterText("zzz");
    expect(host.textContent).toContain("friends.empty_search");
  });

  it(PAGING_CASE, () => {
    const loadMore = vi.fn();
    flushAct(() =>
      viewRoot.render(
        <FriendsList
          items={[makeFriend("a")]}
          personOf={(record) => record.user}
          renderRow={(record) => (
            <PersonRow key={record.user.id} entry={record} onRemove={vi.fn()} />
          )}
          status="ready"
          hasMore
          onLoadMore={loadMore}
          onRetry={vi.fn()}
          emptyTitle="empty"
          emptyText="text"
        />,
      ),
    );
    expect(loadMore).not.toHaveBeenCalled();
    const searchInput = host.querySelector("input") as HTMLInputElement;
    flushAct(() => {
      const inputCtor = HTMLInputElement;
      Object.getOwnPropertyDescriptor(inputCtor.prototype, "value")?.set?.call(
        searchInput,
        "x",
      );
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(loadMore).toHaveBeenCalled();
  });
});
