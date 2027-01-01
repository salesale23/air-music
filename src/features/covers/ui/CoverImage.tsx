import Picture, { type ImageProps as PictureProps } from "./AppImage";
import * as react from "react";
import {
  markCoverReady as flagCoverReady,
  useCoverCrossOrigin as useRegistryCors,
  useRenderedCoverSrc as useCentroidSrc,
} from "../lib/coverArt";
import { loadCoverLocally as fetchLocalCover } from "../lib/coverLocal";

const { useEffect, useRef, useState } = react;

type CoverImageModel = Omit<PictureProps, "src" | "onError"> & {
  src: string;
};

const DEFAULT_SIZE_PATTERN = /\/(?:maxresdefault|sddefault)\.jpg(?:\?|$)/i;
const DEFAULT_SIZE_REPLACEMENT = /\/(?:maxresdefault|sddefault)\.jpg(\?|$)/i;
const RETRY_BACKOFF_MS = [1000, 5000, 20000];

function hqDefaultUrl(url: string): string | undefined {
  if (!DEFAULT_SIZE_PATTERN.test(url)) return undefined;
  const lowered = url.replace(DEFAULT_SIZE_REPLACEMENT, "/hqdefault.jpg$1");
  return lowered !== url ? lowered : undefined;
}

// renders cover art: falls back to the main process when the cdn fails, and retries on its own
const CoverImage = ({
  src,
  onLoad,
  crossOrigin: corsPref = "anonymous",
  ...rest
}: CoverImageModel) => {
  const centralSrc = useCentroidSrc(src);
  const registryCors = useRegistryCors(src);
  const baseCors = corsPref ? registryCors : undefined;
  const [localSrc, setLocalSrc] = useState<string | undefined>(undefined);
  const [retries, setRetries] = useState(0);
  const [cors, setCors] = useState<PictureProps["crossOrigin"]>(baseCors);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    const pending = timerRef.current;
    if (pending === null) return;
    clearTimeout(pending);
    timerRef.current = null;
  };

  useEffect(() => {
    setLocalSrc(undefined);
    setRetries(0);
    setCors(baseCors);
    clearTimer();
  }, [src, baseCors]);

  useEffect(() => clearTimer, []);

  const activeSrc = localSrc || centralSrc || src;

  const scheduleRetry = (restart: boolean) => {
    if (retries >= RETRY_BACKOFF_MS.length) return;
    clearTimer();
    timerRef.current = setTimeout(() => {
      if (restart) setLocalSrc(src);
      setRetries((prev) => prev + 1);
    }, RETRY_BACKOFF_MS[retries]);
  };

  const onImageError = () => {
    // When CORS mode fails (for example a file:// origin in Electron, or a CDN without CORS
    // headers), switch straight to plain no-cors mode so the artwork is never blank.
    if (cors === "anonymous") {
      setCors(undefined);
      return;
    }

    // Some YouTube videos have no maxresdefault or sddefault and answer 404; use hqdefault instead
    const hqUrl = hqDefaultUrl(activeSrc);
    if (hqUrl && hqUrl !== localSrc) {
      setLocalSrc(hqUrl);
      return;
    }

    if (activeSrc.startsWith("data:")) {
      scheduleRetry(true);
      return;
    }
    void fetchLocalCover(src).then((data) => {
      if (data) setLocalSrc(data);
      else scheduleRetry(false);
    });
  };

  const renderKey = `${activeSrc}-${cors ?? "nocors"}-${retries}`;

  return (
    <Picture
      {...rest}
      key={renderKey}
      src={activeSrc}
      crossOrigin={cors}
      onLoad={(event) => {
        flagCoverReady(src, activeSrc, cors !== "anonymous");
        onLoad?.(event);
      }}
      onError={onImageError}
    />
  );
};

export default CoverImage;
