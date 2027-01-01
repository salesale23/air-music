import { call } from "../call";
import { waveBatchOf } from "../radioOrigin";
import type { ApiResponse } from "@/shared/contracts";

export type HiddenItem = ApiResponse<"POST /v1/me/hidden">;
export type HiddenKind = HiddenItem["kind"];

export const hiddenApi = {
  async listHidden(): Promise<HiddenItem[]> {
    const page = await call("GET /v1/me/hidden");
    return page.items;
  },

  hideFromRecommendations(
    kind: HiddenKind,
    track: {
      id: string;
    },
  ): Promise<HiddenItem> {
    const waveBatchId = waveBatchOf(track.id);
    const body = waveBatchId
      ? { kind, trackId: track.id, waveBatchId }
      : { kind, trackId: track.id };
    return call("POST /v1/me/hidden", { body });
  },

  async unhideFromRecommendations(id: string): Promise<void> {
    await call("DELETE /v1/me/hidden/:hiddenId", { params: { hiddenId: id } });
  },
};
