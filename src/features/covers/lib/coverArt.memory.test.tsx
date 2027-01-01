import {
  describe as suite,
  it as scenario,
  expect as check,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import { createRoot as makeRoot } from "react-dom/client";
import { act } from "react";
import Cover from "../ui/CoverImage";
import {
  clearCoverRegistry as resetRegistry,
  getCoverElement as coverElementOf,
  isCoverReady as coverIsReady,
  markCoverReady as markReady,
  preloadCoverArt as preloadCover,
} from "./coverArt";

const env = globalThis as Record<string, unknown>;
env.IS_REACT_ACT_ENVIRONMENT = true;

const SUITE = "cover registry memory";
const BROWSED_LOG = "cover registry after browsing";
const LOAD_EVENT = "load";
const ERROR_EVENT = "error";
const IMG_TAG = "img";
const BLOCK_TAG = "div";

const OriginalImage = window.Image;
let built: HTMLImageElement[] = [];

class TrackedImage extends OriginalImage {
  constructor(w?: number, h?: number) {
    super(w, h);
    built.push(this);
  }
}

const COVER_TOTAL = 2000;
const PAGE_SIZE = 100;
const coverHref = (n: number) => `https://example.com/covers/${n}.jpg`;

const fire = (node: HTMLImageElement, kind: string) => {
  node.dispatchEvent(new Event(kind));
};

async function renderCovers(urls: string[]) {
  const host = document.createElement(BLOCK_TAG);
  document.body.appendChild(host);
  const root = makeRoot(host);
  await act(async () => {
    root.render(
      <div>
        {urls.map((url) => (
          <Cover key={url} src={url} width={48} height={48} />
        ))}
      </div>,
    );
  });
  const nodes = Array.from(host.querySelectorAll(IMG_TAG));
  await act(async () => {
    nodes.forEach((node) => fire(node, LOAD_EVENT));
  });
  return {
    imgs: nodes,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

async function sweepCovers() {
  const seen = new Set<HTMLImageElement>();
  for (let start = 0; start < COVER_TOTAL; start += PAGE_SIZE) {
    const batch = Array.from({ length: PAGE_SIZE }, (_, k) =>
      coverHref(start + k),
    );
    const page = await renderCovers(batch);
    page.imgs.forEach((node) => seen.add(node));
    await page.unmount();
  }
  const everyUrl = Array.from({ length: COVER_TOTAL }, (_, k) => coverHref(k));
  const kept = everyUrl.filter((url) => coverIsReady(url));
  const refs = everyUrl
    .map((url) => coverElementOf(url))
    .filter((node): node is HTMLImageElement => !!node);
  return {
    keptEntries: kept.length,
    renderedLeft: refs.filter((node) => seen.has(node)).length,
    detachedLeft: refs.filter((node) => !node.isConnected && node.parentNode)
      .length,
    refCount: refs.length,
    perCover: built.length / COVER_TOTAL,
  };
}

let pendingLoad: Promise<unknown> | null = null;

async function preloadAndFire(url: string) {
  pendingLoad = preloadCover(url);
  const node = built[built.length - 1];
  fire(node, LOAD_EVENT);
  await pendingLoad;
  return node;
}

suite(SUITE, () => {
  beforeEach(() => {
    built = [];
    window.Image = TrackedImage as typeof Image;
    resetRegistry();
  });

  afterEach(() => {
    window.Image = OriginalImage;
    resetRegistry();
  });

  scenario(
    "stays bounded and holds no rendered dom after browsing 2000 covers",
    async () => {
      const result = await sweepCovers();
      console.info(BROWSED_LOG, JSON.stringify(result));
      check(result.renderedLeft).toBe(0);
      check(result.detachedLeft).toBe(0);
      check(result.perCover).toBe(0);
      check(result.keptEntries).toBeLessThanOrEqual(300);
      check(result.keptEntries).toBeGreaterThan(0);
    },
    60_000,
  );

  scenario(
    "revisits a recent page without a new fetch and keeps the working fallback url",
    async () => {
      const target = "https://example.com/covers/revisit.jpg";
      const fallback = "https://covers.example.com/revisit.jpg";
      markReady(target, fallback);
      const page = await renderCovers([target]);
      check(page.imgs[0].getAttribute("src")).toBe(fallback);
      check(built.length).toBe(0);
      await page.unmount();
      check(coverIsReady(target)).toBe(true);
    },
  );

  scenario(
    "serves decoded images to pixel consumers from a small owned cache",
    async () => {
      const urls = Array.from({ length: 12 }, (_, k) => coverHref(k));
      const page = await renderCovers(urls);
      await page.unmount();
      for (const url of urls) {
        const node = await preloadAndFire(url);
        const element = coverElementOf(url);
        check(element).toBe(node);
        check(element?.isConnected).toBe(false);
        check(element?.parentNode).toBeNull();
      }
      check(built.length).toBe(12);
      const held = urls.filter((url) => coverElementOf(url)).length;
      check(held).toBe(8);
      check(coverElementOf(urls[11])).toBe(built[11]);
      check(coverElementOf(urls[0])).toBeUndefined();
    },
  );

  scenario("resolves the decoded image by its effective url", async () => {
    const target = "https://example.com/covers/proxied.jpg";
    const fallback = "https://covers.example.com/proxied.jpg";
    markReady(target, fallback);
    const pending = preloadCover(fallback);
    const node = built[built.length - 1];
    check(node.src).toBe(fallback);
    fire(node, LOAD_EVENT);
    await pending;
    check(coverElementOf(fallback)).toBe(node);
    check(coverElementOf(target)).toBe(node);
    check(built.length).toBe(1);
  });

  scenario("still retries a cover that failed entirely", async () => {
    const bad = "https://example.com/covers/broken.jpg";
    const failed = preloadCover(bad);
    fire(built[0], ERROR_EVENT);
    await vi.waitFor(() => check(built.length).toBe(2));
    check(built[1].crossOrigin).toBeFalsy();
    check(built[1].src).toBe(bad);
    fire(built[1], ERROR_EVENT);
    await failed;
    check(coverIsReady(bad)).toBe(false);
    void preloadCover(bad);
    check(built.length).toBe(3);
    check(built[2].src).toBe(bad);
  });
});
