import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRoot as newRoot,
  type Root as RootHandle,
} from "react-dom/client";

vi.mock("@/shared/ui/DropdownMenu", () => {
  const DropdownMenu = () => null;
  return { default: DropdownMenu };
});
vi.mock("@/languages", () => {
  const useTranslation = () => ({ t: (key: string) => key });
  return { useTranslation };
});
vi.mock("@/features/artist", () => {
  const ArtistLink = ({ name }: { name?: string }) => <span>{name}</span>;
  return { ArtistLink };
});
vi.mock("@/features/covers/ui/CoverImage", () => {
  const CoverImage = () => null;
  return { default: CoverImage };
});
vi.mock("@/features/covers/lib/coverArt", () => {
  const isCoverReady = () => true;
  return { isCoverReady };
});

import Card from "./SongCard";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOST_TAG = "div";
const TITLE = "4 Raws";
const ARTIST = "EsDeeKid";
const EMPTY = "";
const SC_ID = "sc:2116580628";
const YT_ID = "gt_Oe2yGE4o";
const BADGE_QUERY = '[aria-label="SoundCloud"]';

const SUITE = "SongCard source badge";
const T_SHOW = "shows the SoundCloud icon only when a list asks for it";
const T_OFF =
  "stays off by default, so queues, playlists and the rest never show it";
const T_YT = "never marks a YouTube track, even where it is asked for";

type BadgeProps = { id: string; showSource?: boolean };

let root: RootHandle | null = null;
let stage: HTMLElement | null = null;

function badgeShown(props: BadgeProps): boolean {
  const el = document.createElement(HOST_TAG);
  document.body.appendChild(el);
  stage = el;
  root = newRoot(el);
  act(() => {
    root!.render(
      <Card title={TITLE} artists={ARTIST} coverUrl={EMPTY} {...props} />,
    );
  });
  return el.querySelector(BADGE_QUERY) !== null;
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  stage?.remove();
  root = null;
  stage = null;
});

describe(SUITE, () => {
  it(T_SHOW, () => {
    expect(badgeShown({ id: SC_ID, showSource: true })).toBe(true);
  });

  it(T_OFF, () => {
    expect(badgeShown({ id: SC_ID })).toBe(false);
  });

  it(T_YT, () => {
    expect(badgeShown({ id: YT_ID, showSource: true })).toBe(false);
  });
});
