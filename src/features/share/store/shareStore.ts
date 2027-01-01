import { create } from "zustand";
import type { SharedItem } from "@/shared/api/endpoints/shares";
import { buildShareUrl } from "@/shared/utils/share";
import { showToast } from "@/shared/ui/Toast";

const MAX_TEXT = 300;
const MAX_ARTWORK_URL = 500;

interface ShareState {
  open: boolean;
  item: SharedItem | null;
  close: () => void;
}

export const useShareStore = create<ShareState>()((set) => ({
  open: false,
  item: null,
  close: () => set({ open: false }),
}));

function sanitise(item: SharedItem): SharedItem {
  const artwork = item.artworkUrl;
  return {
    kind: item.kind,
    itemId: item.itemId,
    title: item.title.slice(0, MAX_TEXT) || item.itemId,
    subtitle: item.subtitle?.slice(0, MAX_TEXT) || undefined,
    artworkUrl:
      artwork?.startsWith("https://") && artwork.length <= MAX_ARTWORK_URL
        ? artwork
        : undefined,
  };
}

export function openShare(item: SharedItem, failureMessage?: string): void {
  if (!navigator.clipboard) return;
  const link = buildShareUrl(item.kind, item.itemId);
  navigator.clipboard.writeText(link).then(
    () => useShareStore.setState({ open: true, item: sanitise(item) }),
    () => {
      if (failureMessage) showToast(failureMessage, "error");
    },
  );
}
