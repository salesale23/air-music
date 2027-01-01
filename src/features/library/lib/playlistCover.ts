import { api, ApiError } from "@/shared/api";

export const COVER_OUTPUT_SIDE = 1024;
export const COVER_MAX_PICK_BYTES = 40 * 1024 * 1024;
/** Local pictures stay on this PC, so they are kept smaller than server uploads. */
export const LOCAL_COVER_MAX_SIDE = 640;
export const LOCAL_COVER_QUALITY = 0.86;

const PICKABLE = ["image/png", "image/jpeg", "image/webp"];
const SMALLEST_OUTPUT_SIDE = 200;

export type PlaylistCoverErrorKey =
  | "image_type"
  | "image_animated"
  | "image_too_big"
  | "image_too_small"
  | "media_unavailable"
  | "rate_limited"
  | "upload_failed"
  | "failed";

export class PlaylistCoverError extends Error {
  readonly key: PlaylistCoverErrorKey;

  constructor(key: PlaylistCoverErrorKey, options?: { cause?: unknown }) {
    super(key, options);
    this.name = "PlaylistCoverError";
    this.key = key;
  }
}

const API_ERRORS: Record<string, PlaylistCoverErrorKey> = {
  UNSUPPORTED_IMAGE: "image_type",
  IMAGE_TOO_LARGE: "image_too_big",
  IMAGE_TOO_SMALL: "image_too_small",
  IMAGE_NOT_SQUARE: "upload_failed",
  UPLOAD_MISMATCH: "upload_failed",
  UPLOAD_MISSING: "upload_failed",
  UPLOAD_NOT_FOUND: "upload_failed",
  MEDIA_UNAVAILABLE: "media_unavailable",
  RATE_LIMITED: "rate_limited",
};

export function playlistCoverErrorKey(error: unknown): PlaylistCoverErrorKey {
  if (error instanceof PlaylistCoverError) return error.key;
  if (!(error instanceof ApiError)) return "failed";
  const { code } = error;
  if (!code || !API_ERRORS[code]) return "failed";
  if (code === "UNSUPPORTED_IMAGE" && /animated/i.test(error.message)) {
    return "image_animated";
  }
  return API_ERRORS[code];
}

export function checkPickedFile(file: File): PlaylistCoverErrorKey | null {
  const { type, size } = file;
  // the one animated format offered by the picker is turned away up front
  if (type === "image/gif") return "image_animated";
  if (!PICKABLE.includes(type)) return "image_type";
  if (size > COVER_MAX_PICK_BYTES) return "image_too_big";
  return null;
}

export interface CoverCrop {
  x: number;
  y: number;
  side: number;
}

export function centerCropOf(width: number, height: number): CoverCrop {
  const side = Math.min(width, height);
  const x = (width - side) / 2;
  const y = (height - side) / 2;
  return { x, y, side };
}

export function loadImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    const settle = (loaded: boolean) => {
      URL.revokeObjectURL(objectUrl);
      if (loaded) resolve(image);
      else reject(new PlaylistCoverError("image_type"));
    };
    image.onload = () => settle(true);
    image.onerror = () => settle(false);
    image.src = objectUrl;
  });
}

export function outputSideOf(
  crop: CoverCrop,
  maxSide = COVER_OUTPUT_SIDE,
): number {
  const wanted = Math.min(maxSide, Math.floor(crop.side));
  return Math.max(SMALLEST_OUTPUT_SIDE, wanted);
}

function webpBlobOf(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality),
  );
}

export async function renderCover(
  image: HTMLImageElement,
  crop: CoverCrop,
  maxSide = COVER_OUTPUT_SIDE,
  quality = 0.92,
): Promise<Blob> {
  const side = outputSideOf(crop, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) throw new PlaylistCoverError("failed");
  context.imageSmoothingQuality = "high";
  const extent = crop.side;
  context.drawImage(image, crop.x, crop.y, extent, extent, 0, 0, side, side);
  const blob = await webpBlobOf(canvas, quality);
  if (!blob || blob.type !== "image/webp") {
    throw new PlaylistCoverError("failed");
  }
  return blob;
}

export function preloadImage(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    let timer = 0;
    const finish = (loaded: boolean) => {
      window.clearTimeout(timer);
      resolve(loaded);
    };
    timer = window.setTimeout(() => finish(false), timeoutMs);
    image.crossOrigin = "anonymous";
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = url;
  });
}

type CoverUpload = Awaited<ReturnType<typeof api.createPlaylistCoverUpload>>;

async function putCoverBlob(upload: CoverUpload, blob: Blob): Promise<void> {
  let response: Response | undefined;
  try {
    response = await fetch(upload.url, {
      method: upload.method,
      headers: { "content-type": upload.headers["content-type"] },
      body: blob,
    });
  } catch (cause) {
    throw new PlaylistCoverError("upload_failed", { cause });
  }
  if (!response.ok) throw new PlaylistCoverError("upload_failed");
}

export async function uploadPlaylistCover(playlistId: string, blob: Blob) {
  const upload = await api.createPlaylistCoverUpload(playlistId, {
    contentType: "image/webp",
    size: blob.size,
  });
  await putCoverBlob(upload, blob);
  return api.finishPlaylistCover(playlistId, upload.uploadId);
}
