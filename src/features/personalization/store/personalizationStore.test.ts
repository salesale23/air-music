import { beforeEach, describe, expect, it } from "vitest";
import {
  computeAiHidden,
  usePersonalizationStore,
  type AiHideState,
} from "./personalizationStore";

const UPLOADER_A = "UCpIAEw7BHxKoXczhL--km7w";
const UPLOADER_B = "UCB2IiiENlr-nhsjWb7HfFAg";

function emptyState(): AiHideState & {
  aiUploaders: { id: string; name: string; at: number }[];
} {
  return {
    aiDetection: true,
    aiResults: {},
    aiOverrides: {},
    aiUploaders: [],
  };
}

describe("AI hiding by uploader", () => {
  beforeEach(async () => {
    // Let the boot-time account load settle before setting test state.
    await new Promise((resolve) => setTimeout(resolve, 0));
    usePersonalizationStore.setState({
      accountKey: "local",
      loaded: true,
      aiDetection: true,
      aiResults: {},
      aiOverrides: {},
      aiUploaders: [],
      notInterested: [],
    });
  });

  it("hides every song from a blocked uploader, even with a clean result and another artist", () => {
    const state: AiHideState = {
      ...emptyState(),
      aiUploaders: [{ id: UPLOADER_A, name: "WickedAI", at: 1 }],
      aiResults: {
        clean: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A, uploaderName: "WickedAI" },
        other: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_B, uploaderName: "Hrothiland" },
      },
    };
    expect(computeAiHidden("clean", state)).toBe(true);
    expect(computeAiHidden("other", state)).toBe(false);
    expect(computeAiHidden({ id: "unchecked" }, state)).toBe(false);
  });

  it("keeps 'wrong detection' above an uploader block and hides nothing when detection is off", () => {
    const base: AiHideState = {
      ...emptyState(),
      aiUploaders: [{ id: UPLOADER_A, name: "WickedAI", at: 1 }],
      aiResults: {
        song: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A },
      },
    };
    expect(computeAiHidden("song", { ...base, aiOverrides: { song: "human" } })).toBe(false);
    expect(computeAiHidden("song", { ...base, aiDetection: false })).toBe(false);
  });

  it("marking songs blocks their uploaders, not credited artist names, and Undo reverts both", () => {
    const store = usePersonalizationStore;
    store.setState({
      aiResults: {
        t1: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A, uploaderName: "WickedAI" },
        t2: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_B, uploaderName: "Hrothiland" },
        official: { ai: false, reason: "clean", at: 1 },
        sibling: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A, uploaderName: "WickedAI" },
      },
    });
    // The same uploader on two marked songs is only added once; official releases add none.
    const undo = store.getState().markTracksAsAi([{ id: "t1" }, { id: "t2" }, { id: "official" }]);
    expect(undo.ids).toEqual(["t1", "t2", "official"]);
    expect(undo.uploaderIds).toEqual([UPLOADER_A, UPLOADER_B]);
    const marked = store.getState();
    expect(marked.aiUploaders.map((entry) => entry.id)).toEqual([UPLOADER_A, UPLOADER_B]);
    expect(marked.aiUploaders.map((entry) => entry.name)).toEqual(["WickedAI", "Hrothiland"]);
    expect(marked.aiOverrides).toEqual({ t1: "ai", t2: "ai", official: "ai" });
    expect(marked.aiUploaders.some((entry) => entry.name === "Hrothiland")).toBe(true);
    // Another song by a blocked uploader is hidden right away.
    expect(computeAiHidden("sibling", marked)).toBe(true);

    store.getState().undoMarkAi(undo);
    const undone = store.getState();
    expect(undone.aiOverrides).toEqual({});
    expect(undone.aiUploaders).toEqual([]);
    expect(computeAiHidden("sibling", undone)).toBe(false);
  });

  it("removing a blocked uploader shows its songs again without touching the song marks", () => {
    const store = usePersonalizationStore;
    store.setState({
      aiOverrides: { t1: "ai" },
      aiResults: {
        t1: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A, uploaderName: "WickedAI" },
        sibling: { ai: false, reason: "clean", at: 1, uploaderId: UPLOADER_A, uploaderName: "WickedAI" },
      },
      aiUploaders: [{ id: UPLOADER_A, name: "WickedAI", at: 1 }],
    });
    store.getState().unflagAiUploader(UPLOADER_A);
    const state = store.getState();
    expect(state.aiUploaders).toEqual([]);
    expect(state.aiOverrides).toEqual({ t1: "ai" });
    expect(computeAiHidden("sibling", state)).toBe(false);
    expect(computeAiHidden("t1", state)).toBe(true);
  });

  it("blocks the uploader found after marking, and the same Undo handle removes it", () => {
    const store = usePersonalizationStore;
    const undo = store.getState().markTracksAsAi([{ id: "late" }]);
    expect(undo.uploaderIds).toEqual([]);
    // Late lookup result for the still-marked song: uploader is added and tracked by Undo.
    store.getState().recordMarkedUploader("late", UPLOADER_A, "WickedAI");
    expect(store.getState().aiUploaders.map((entry) => entry.id)).toEqual([UPLOADER_A]);
    expect(store.getState().aiResults.late).toBeUndefined();
    expect(undo.uploaderIds).toEqual([UPLOADER_A]);
    store.getState().undoMarkAi(undo);
    expect(store.getState().aiUploaders).toEqual([]);

    // A lookup finishing after Undo must not block the uploader.
    store.getState().recordMarkedUploader("late", UPLOADER_A, "WickedAI");
    expect(store.getState().aiUploaders).toEqual([]);
  });
});
