import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth-session", () => ({
  getAuthSession: () => ({ accessToken: "token", refreshToken: "refresh" }),
  getSessionExpiryMs: () => Date.now() + 60_000,
  getValidAccessToken: async () => "token",
  refreshAuthSession: async () => null,
  setAuthSession: () => undefined,
}));
vi.mock("./baseUrl", () => ({ getApiBaseUrl: () => "https://api.test" }));
vi.mock("@/shared/ui/Toast", () => ({ showToast: () => undefined }));

import { call } from "./call";
import { ApiError } from "./apiError";

const fetchMock = vi.fn();

function answer(status: number, body?: unknown) {
  fetchMock.mockImplementationOnce(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
  );
}

function request(): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init };
}

describe("call", () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("calls the route of the key with its query and answers its body", async () => {
    answer(200, { items: [], nextCursor: null });
    const page = await call("GET /v1/me/likes", {
      query: { limit: 5, cursor: "c1" },
    });
    const { url, init } = request();
    expect(page.nextCursor).toBeNull();
    expect(url).toBe("https://api.test/v1/me/likes?limit=5&cursor=c1");
    expect(init).toMatchObject({
      method: "GET",
      headers: { Authorization: "Bearer token" },
    });
  });

  it("sends params and a json body, a 204 answers undefined", async () => {
    answer(204);
    await expect(
      call("PUT /v1/me/likes/:trackId", {
        params: { trackId: "dQw4w9WgXcQ" },
        body: { waveBatchId: "00000000-0000-4000-8000-000000000000" },
      }),
    ).resolves.toBeUndefined();
    const { url, init } = request();
    expect(url).toBe("https://api.test/v1/me/likes/dQw4w9WgXcQ");
    expect(init).toMatchObject({
      method: "PUT",
      body: '{"waveBatchId":"00000000-0000-4000-8000-000000000000"}',
      headers: { "Content-Type": "application/json" },
    });
  });

  it("throws an ApiError with the code and details of the answer", async () => {
    const details = { reason: "private" };
    answer(403, {
      statusCode: 403,
      error: "Forbidden",
      code: "FORBIDDEN",
      message: "Forbidden.",
      details,
    });
    const error = await call("POST /v1/me/playlists", {
      body: { title: "Mine" },
    }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      details,
    });
  });
});
