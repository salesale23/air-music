import { describe, expect, it } from "vitest";
import { createEmptyAccountData, normalizeAccountData } from "./accountData";

describe("account data file", () => {
  it("defaults AI detection to on", () => {
    expect(createEmptyAccountData().aiDetection).toBe(true);
    expect(normalizeAccountData(undefined).aiDetection).toBe(true);
  });

  it("keeps only known fields with bounded lengths", () => {
    const clean = normalizeAccountData({
      version: 99,
      aiDetection: false,
      token: "secret",
      aiResults: {
        a: {
          ai: false,
          reason: "clean",
          at: 10,
          uploaderId: "UCpIAEw7BHxKoXczhL--km7w",
          uploaderName: "WickedAI",
          raw: "dropped",
        },
        b: { ai: "yes" },
        c: { ai: false, reason: "clean", uploaderName: "Without ID" },
      },
      aiOverrides: { a: "human", b: "ai", c: "robot" },
      aiUploaders: [
        { id: "UCpIAEw7BHxKoXczhL--km7w", name: "WickedAI", at: 7, extra: "dropped" },
        { id: "UCpIAEw7BHxKoXczhL--km7w", name: "Duplicate", at: 9 },
        { id: "  ", name: "Blank" },
        { name: "No ID" },
      ],
      notInterested: [
        { id: "x", title: "T", artist: "A", genre: "pop", tags: ["x", "y"], at: 5, extra: 1 },
        { id: "x", title: "dup" },
        { title: "missing id" },
      ],
    });
    expect(clean).toEqual({
      version: 1,
      aiDetection: false,
      aiResults: {
        a: {
          ai: false,
          reason: "clean",
          at: 10,
          uploaderId: "UCpIAEw7BHxKoXczhL--km7w",
          uploaderName: "WickedAI",
        },
        c: { ai: false, reason: "clean", at: 0 },
      },
      aiOverrides: { a: "human", b: "ai" },
      aiUploaders: [{ id: "UCpIAEw7BHxKoXczhL--km7w", name: "WickedAI", at: 7 }],
      notInterested: [{ id: "x", title: "T", artist: "A", genre: "pop", tags: ["x", "y"], at: 5 }],
    });
  });

  it("defaults blocked uploaders to an empty list", () => {
    expect(createEmptyAccountData().aiUploaders).toEqual([]);
    expect(normalizeAccountData({ aiUploaders: "nope" }).aiUploaders).toEqual([]);
  });

  it("drops old artist-name lists and keeps only uploader IDs", () => {
    const clean = normalizeAccountData({
      aiArtists: [{ name: "Hrothiland", at: 7 }],
      aiUploaders: [{ id: "sc_user_42", name: "Someone", at: 3 }],
    });
    expect(clean.aiUploaders).toEqual([{ id: "sc_user_42", name: "Someone", at: 3 }]);
    expect("aiArtists" in clean).toBe(false);
  });
});
