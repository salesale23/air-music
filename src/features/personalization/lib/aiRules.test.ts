import { describe, expect, it } from "vitest";
import {
  BUILT_IN_AI_ARTISTS,
  classifyLocal,
  classifyWithMetadata,
  descriptionSignalsAi,
  isEligibleReleaseYear,
  matchesAiArtist,
  tagSignalsAi,
  titleSignalsAi,
  channelSignalsAi,
} from "./aiRules";

describe("AI detection rules", () => {
  it("matches the built-in AI artist list by name, including leading 'the'", () => {
    expect(BUILT_IN_AI_ARTISTS.length).toBeGreaterThan(0);
    expect(matchesAiArtist("AIVA")).toBe(true);
    expect(matchesAiArtist("The Velvet Sundown")).toBe(true);
    expect(matchesAiArtist("velvet sundown")).toBe(true);
    expect(matchesAiArtist("Ade & Dadabots")).toBe(true);
    expect(matchesAiArtist("Ade")).toBe(false);
  });

  it("needs clear AI wording and never matches a lone 'ai'", () => {
    expect(titleSignalsAi("Midnight (AI generated)")).toBe(true);
    expect(titleSignalsAi("Made with Suno")).toBe(true);
    expect(titleSignalsAi("AI")).toBe(false);
    expect(titleSignalsAi("Air Guitar")).toBe(false);
    expect(titleSignalsAi("Rainy Day")).toBe(false);
  });

  it("reads source tags, channels and descriptions", () => {
    expect(tagSignalsAi("suno")).toBe(true);
    expect(tagSignalsAi("ai-generated")).toBe(true);
    expect(tagSignalsAi("synthwave")).toBe(false);
    expect(tagSignalsAi("ai")).toBe(false);
    expect(channelSignalsAi("Suno")).toBe(true);
    expect(channelSignalsAi("Ade's Channel")).toBe(false);
    expect(descriptionSignalsAi("Generated with Udio")).toBe(true);
    expect(descriptionSignalsAi("Listen on https://suno.com/song/abc")).toBe(true);
    expect(descriptionSignalsAi("Recorded live in 2024")).toBe(false);
  });

  it("only checks songs released in 2023 or later, or with an unknown date", () => {
    expect(isEligibleReleaseYear("2022-11-01")).toBe(false);
    expect(isEligibleReleaseYear("2023-01-01")).toBe(true);
    expect(isEligibleReleaseYear("2025")).toBe(true);
    expect(isEligibleReleaseYear(undefined)).toBe(true);
    expect(isEligibleReleaseYear("")).toBe(true);
  });

  it("classifies locally before any metadata lookup", () => {
    expect(
      classifyLocal({ id: "a", title: "Old AI Song", artists: "AIVA", releaseDate: "2021" }),
    ).toEqual({ ai: false, reason: "old-release" });
    expect(
      classifyLocal({ id: "b", title: "Something", artists: "AIVA", releaseDate: "2024" }),
    ).toEqual({ ai: true, reason: "artist" });
    expect(
      classifyLocal({ id: "c", title: "New Song", artists: "Human", tags: ["suno"] }),
    ).toEqual({ ai: true, reason: "source-tag" });
    expect(
      classifyLocal({ id: "d", title: "Song (AI generated)", artists: "Human" }),
    ).toEqual({ ai: true, reason: "title" });
    expect(classifyLocal({ id: "e", title: "Plain Song", artists: "Human" })).toBeNull();
  });

  it("uses channel and description metadata when local signals are absent", () => {
    const info = { id: "f", title: "Plain Song", artists: "Someone" };
    expect(classifyWithMetadata(info, { channel: "Suno" })).toEqual({ ai: true, reason: "channel" });
    expect(classifyWithMetadata(info, { description: "Made with AI, Udio" })).toEqual({
      ai: true,
      reason: "description",
    });
    expect(classifyWithMetadata(info, { channel: "Someone", description: "Live take" })).toEqual({
      ai: false,
      reason: "clean",
    });
  });
});
