import type { TrackAudioVariant } from "../types";
import { asRecord } from "@air/shared/json";

/** Tells playable greyed-out rows apart from ones YouTube Music cannot play at all. */

const GREYED_OUT_POLICY = "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT";

function listRendererOf(raw: unknown) {
  const item = asRecord(raw);
  return asRecord(item?.musicResponsiveListItemRenderer) ?? item;
}

function containsWatchEndpoint(renderer: Record<string, unknown>): boolean {
  return JSON.stringify(renderer).includes('"watchEndpoint"');
}

export function isUnplayableRow(raw: unknown): boolean {
  const renderer = listRendererOf(raw);
  if (!renderer || renderer.musicItemRendererDisplayPolicy !== GREYED_OUT_POLICY) return false;
  return !renderer.menu && !containsWatchEndpoint(renderer);
}

export function isPremiumUpsellRow(raw: unknown): boolean {
  const renderer = listRendererOf(raw);
  return (
    isUnplayableRow(renderer) &&
    JSON.stringify(renderer).includes('"panelId":"PApremium_upsell"')
  );
}

export function audioVariantOf(raw: unknown): TrackAudioVariant | undefined {
  const renderer = listRendererOf(raw);
  if (!renderer) return undefined;
  if (renderer.musicItemRendererDisplayPolicy === GREYED_OUT_POLICY) {
    return isUnplayableRow(renderer) ? undefined : "premium-only";
  }
  if (JSON.stringify(renderer).includes('"MUSIC_VIDEO_TYPE_OMV"')) return "music-video";
  return undefined;
}