import {
  createInnertubeRequest,
  userContext,
  type InnertubeRequestOptions,
} from "@air/ytmusic";
import {
  getClientVisitorData,
  resetClientVisitorData,
} from "../session/visitorSession";
import {
  getYoutubeAuthorization,
  getYoutubePageId,
} from "../auth/youtubeAuthSession";
import { USER_AGENT_HEADER_OVERRIDE } from "./userAgentOverride";

export {
  InnertubeError,
  WEB_PROFILE,
  WEB_REMIX_PROFILE,
  type InnertubeProfile,
  type InnertubeRequestOptions,
} from "@air/ytmusic";
export { USER_AGENT_HEADER_OVERRIDE };

export type InnertubeEndpoint =
  "search" | "browse" | "next" | "player" | "account/accounts_list";

/** the visitor session shared by every innerTube call */
const visitor = {
  read: getClientVisitorData,
  reset: resetClientVisitorData,
};

/** signed-in calls act as the selected brand account, guests as no account */
export function buildUserContext(
  authorization: string | null,
): Record<string, unknown> {
  return userContext(authorization ? getYoutubePageId() : null);
}

export function resetInnertubeVisitorData(): void {
  visitor.reset();
}

const send = createInnertubeRequest({
  visitorData: visitor.read,
  onSessionRejected: visitor.reset,
  authorization: getYoutubeAuthorization,
  onBehalfOfUser: getYoutubePageId,
  userAgentHeader: USER_AGENT_HEADER_OVERRIDE,
});

export function postInnertube(
  endpoint: InnertubeEndpoint,
  body: Record<string, unknown>,
  options: InnertubeRequestOptions = {},
): Promise<unknown> {
  return send(endpoint, body, options);
}
