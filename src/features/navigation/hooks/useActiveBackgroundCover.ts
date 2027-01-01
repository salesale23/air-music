import {
  isCoverReady,
  useCoverCrossOrigin,
  useCoverReady,
  useCoverSrc,
} from "@/features/covers";
import { usePageBackdropStore, type PageBackdropOptions } from "@/shared/lib";

export type BackgroundCoverState =
  | { kind: "none" }
  | { kind: "pending" }
  | { kind: "ready"; src: string; crossOrigin?: "anonymous" };

export interface ActiveBackgroundCoverResult {
  cover: BackgroundCoverState;
  pageBackdropOptions?: PageBackdropOptions;
}

export function useActiveBackgroundCover(): ActiveBackgroundCoverResult {
  const pageCoverUrl = usePageBackdropStore((state) => state.coverUrl);
  const pageBackdropOptions = usePageBackdropStore((state) => state.options);
  const coverSrc = useCoverSrc(pageCoverUrl);
  const settled = useCoverReady(pageCoverUrl);
  const crossOrigin = useCoverCrossOrigin(pageCoverUrl);

  let cover: BackgroundCoverState = { kind: "none" };
  const usableUrl = pageCoverUrl && (!settled || isCoverReady(pageCoverUrl));
  if (usableUrl) {
    if (!settled) {
      cover = { kind: "pending" };
    } else if (coverSrc) {
      cover = { kind: "ready", src: coverSrc, crossOrigin };
    }
  }

  return { cover, pageBackdropOptions };
}
