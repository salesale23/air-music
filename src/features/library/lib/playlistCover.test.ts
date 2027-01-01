import { describe, expect, it } from "vitest";
import { ApiError } from "@/shared/api";
import {
  PlaylistCoverError,
  centerCropOf,
  checkPickedFile,
  outputSideOf,
  playlistCoverErrorKey,
} from "./playlistCover";

const file = (type: string, size = 1000) =>
  new File([new Uint8Array(size)], "cover", { type });

const crop = (width: number, height: number) => {
  const { x, y, side } = centerCropOf(width, height);
  return [x, y, side];
};

describe("centerCropOf", () => {
  it("takes the centered square of a wide image", () => {
    expect(crop(2000, 1000)).toEqual([500, 0, 1000]);
  });

  it("takes the centered square of a tall image", () => {
    expect(crop(1000, 3000)).toEqual([0, 1000, 1000]);
  });

  it("keeps a square image whole", () => {
    expect(crop(800, 800)).toEqual([0, 0, 800]);
  });
});

describe("outputSideOf", () => {
  it("caps big crops and keeps small ones above the api minimum", () => {
    const sides = [4000, 600, 120].map((side) =>
      outputSideOf({ x: 0, y: 0, side }),
    );
    expect(sides).toEqual([1024, 600, 200]);
  });
});

describe("checkPickedFile", () => {
  it("accepts png, jpeg and webp", () => {
    const accepted = ["image/png", "image/jpeg", "image/webp"].map((type) =>
      checkPickedFile(file(type)),
    );
    expect(accepted).toEqual([null, null, null]);
  });

  it("refuses gifs as animated, other types as wrong type and huge files", () => {
    const results = [
      checkPickedFile(file("image/gif")),
      checkPickedFile(file("image/svg+xml")),
      checkPickedFile(file("application/pdf")),
      checkPickedFile(file("image/png", 41 * 1024 * 1024)),
    ];
    expect(results).toEqual([
      "image_animated",
      "image_type",
      "image_type",
      "image_too_big",
    ]);
  });
});

describe("playlistCoverErrorKey", () => {
  const of = (code: string, message = "x") => new ApiError(400, message, code);

  it("maps api codes to user messages", () => {
    const cases: Array<[ApiError, string]> = [
      [of("MEDIA_UNAVAILABLE"), "media_unavailable"],
      [of("RATE_LIMITED"), "rate_limited"],
      [of("IMAGE_TOO_SMALL"), "image_too_small"],
      [of("UNSUPPORTED_IMAGE", "Animated"), "image_animated"],
      [of("UNSUPPORTED_IMAGE"), "image_type"],
    ];
    for (const [error, key] of cases) {
      expect(playlistCoverErrorKey(error)).toBe(key);
    }
  });

  it("keeps its own errors and falls back for the rest", () => {
    expect([
      playlistCoverErrorKey(new PlaylistCoverError("upload_failed")),
      playlistCoverErrorKey(new Error("boom")),
    ]).toEqual(["upload_failed", "failed"]);
  });
});
