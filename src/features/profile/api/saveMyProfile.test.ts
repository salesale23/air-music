import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  saveProfileIdentity: vi.fn(),
  changeUsername: vi.fn(),
  createMediaUpload: vi.fn(),
  finishMediaUpload: vi.fn(),
  removeMedia: vi.fn(),
}));

vi.mock("@/shared/api", () => {
  class ApiError extends Error {
    constructor(
      public readonly status: number,
      message: string,
      public readonly code?: string,
    ) {
      super(message);
    }
  }
  const isLocalOnlyBaseUrl = () => false;
  const getAuthSession = () => null;
  return { api, ApiError, isLocalOnlyBaseUrl, getAuthSession };
});

import { ApiError } from "@/shared/api";
import {
  identityInputOf,
  profileSaveErrorKey,
  ProfileSaveError,
  saveMyProfile,
} from "./saveMyProfile";

const IDENTITY = {
  displayName: "vlad",
  bio: "hi",
  nameFont: null,
  telegramHandle: "vlad",
  discord: { username: "vlad_d", displayName: null, avatarUrl: null },
};

const DRAFT_FIELDS = {
  displayName: "vlad",
  username: "vlad",
  avatarUrl: "blob:1",
};

const UPLOAD_BASE = {
  url: "https://r2.example/put",
  method: "PUT",
  headers: { "content-type": "image/png", "content-length": "3" },
};

function uploadTicket(uploadId: string) {
  return { uploadId, ...UPLOAD_BASE };
}

function pngFile() {
  return new File(["abc"], "a.png", { type: "image/png" });
}

function mapDraftToIdentityBody() {
  it("maps the draft to the identity body", () => {
    expect(identityInputOf({ bio: "" })).toEqual({ bio: null });
    expect(identityInputOf({ avatarUrl: null })).toBeNull();
  });
}

describe("saveMyProfile", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  mapDraftToIdentityBody();

  it("sends each change to its endpoint and answers the saved card", async () => {
    api.saveProfileIdentity.mockResolvedValue({
      revision: 1,
      identity: IDENTITY,
    });
    api.changeUsername.mockResolvedValue({ id: "u", username: "vlad" });
    api.createMediaUpload.mockResolvedValue(uploadTicket("up-1"));
    fetchMock.mockResolvedValue({ ok: true });
    api.finishMediaUpload.mockResolvedValue({
      url: "https://media/avatar.png",
    });
    api.removeMedia.mockResolvedValue(undefined);

    const file = pngFile();
    const saved = await saveMyProfile(DRAFT_FIELDS, { avatarUrl: file });

    expect(api.saveProfileIdentity).toHaveBeenCalledWith({
      displayName: "vlad",
    });
    expect(api.changeUsername).toHaveBeenCalledWith("vlad");
    expect(api.createMediaUpload).toHaveBeenCalledWith(
      "avatar",
      "image/png",
      3,
    );
    expect(fetchMock).toHaveBeenCalledWith("https://r2.example/put", {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: file,
    });
    expect(api.finishMediaUpload).toHaveBeenCalledWith("avatar", "up-1");
    expect(saved).toMatchObject({
      displayName: "vlad",
      username: "vlad",
      avatarUrl: "https://media/avatar.png",
      links: { discord: "@vlad_d" },
    });
  });

  it("removes the avatar when cleared in the draft", async () => {
    api.removeMedia.mockResolvedValue(undefined);
    const saved = await saveMyProfile({ avatarUrl: null }, {});
    expect(api.removeMedia).toHaveBeenCalledWith("avatar");
    expect(saved).toMatchObject({ avatarUrl: null });
  });

  it("fails an upload the storage refused", async () => {
    api.createMediaUpload.mockResolvedValue(uploadTicket("up-2"));
    fetchMock.mockResolvedValue({ ok: false });
    const file = pngFile();
    await expect(
      saveMyProfile({ avatarUrl: "blob:2" }, { avatarUrl: file }),
    ).rejects.toMatchObject({ messageKey: "upload_failed" });
    expect(api.finishMediaUpload).not.toHaveBeenCalled();
  });

  it("names the api errors the user can act on", () => {
    const taken = new ApiError(409, "x", "USERNAME_TAKEN");
    expect(profileSaveErrorKey(taken)).toBe("username_taken");
    expect(profileSaveErrorKey(new ProfileSaveError("image_type"))).toBe(
      "image_type",
    );
    expect(profileSaveErrorKey(new Error("boom"))).toBe("save_failed");
  });
});
