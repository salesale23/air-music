import { afterEach, describe, expect, it, vi } from "vitest";

const { getClientVisitorData, resetClientVisitorData } = vi.hoisted(() => ({
  getClientVisitorData: vi.fn(),
  resetClientVisitorData: vi.fn(),
}));

vi.mock("../session/visitorSession", () => ({
  getClientVisitorData,
  resetClientVisitorData,
}));

import { InnertubeError, postInnertube } from "./innertubeClient";

function reply(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubFetchOf(make: () => Response) {
  const fetchMock = vi.fn().mockImplementation(async () => make());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const visitor = (value: string) =>
  getClientVisitorData.mockResolvedValue(value);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("postInnertube", () => {
  it("retries once with a fresh visitor session when youtube rejects the first one", async () => {
    getClientVisitorData
      .mockResolvedValueOnce("stale")
      .mockResolvedValueOnce("fresh");
    const fetchMock = stubFetch(reply(403), reply(200, { ok: true }));

    await expect(
      postInnertube("browse", { browseId: "UClYV6hHlupm_S_ObS1W-DYw" }),
    ).resolves.toEqual({ ok: true });

    const retryHeaders = fetchMock.mock.calls[1][1].headers as Record<
      string,
      string
    >;
    expect([
      resetClientVisitorData.mock.calls.length,
      fetchMock.mock.calls.length,
      retryHeaders["x-goog-visitor-id"],
    ]).toEqual([1, 2, "fresh"]);
  });

  it("gives up after the retry is rejected too", async () => {
    visitor("v");
    stubFetchOf(() => reply(403));

    await expect(
      postInnertube("browse", { browseId: "x" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      postInnertube("browse", { browseId: "x" }),
    ).rejects.toBeInstanceOf(InnertubeError);
  });

  it("does not retry other failures", async () => {
    visitor("v");
    const fetchMock = stubFetchOf(() => reply(500));

    await expect(postInnertube("search", { query: "q" })).rejects.toMatchObject(
      { status: 500 },
    );
    expect([
      fetchMock.mock.calls.length,
      resetClientVisitorData.mock.calls.length,
    ]).toEqual([1, 0]);
  });
});
