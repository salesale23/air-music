import { setAuthSession } from "../auth-session";
import { call } from "../call";
import { request } from "../http/request";
import { proofBody, proofCredentials, withAuthProof } from "./authProof";
import type { AuthProof } from "./authProof";
import type {
  AuthTokens,
  AuthUser,
  RecoveryRequestAccepted,
  UsernameAvailability,
} from "@/shared/contracts";

/** auth calls never try a token refresh, and ride the edge cookie when the check set one */
function proofOptions(proof: AuthProof) {
  return { allowRefresh: false, credentials: proofCredentials(proof) };
}

export const authApi = {
  async login(email: string, password: string): Promise<AuthTokens> {
    const result = await withAuthProof("login", email, (proof) =>
      call(
        "POST /v1/auth/login",
        { body: { email, password, ...proofBody(proof) } },
        proofOptions(proof),
      ),
    );
    setAuthSession(result);
    return result;
  },

  async register(
    email: string,
    password: string,
    username: string,
    displayName: string,
  ): Promise<AuthTokens> {
    const account = {
      email,
      password,
      username: username.trim().toLowerCase(),
      displayName: displayName.trim(),
    };
    const result = await withAuthProof("register", email, (proof) =>
      call(
        "POST /v1/auth/register",
        { body: { ...account, ...proofBody(proof) } },
        proofOptions(proof),
      ),
    );
    setAuthSession(result);
    return result;
  },

  /**
   * Asks for a password reset link to the email. The api answers the same whether or not the
   * email has an account, so this never tells which.
   */
  requestPasswordReset(email: string): Promise<RecoveryRequestAccepted> {
    return withAuthProof("reset", email, (proof) =>
      call(
        "POST /v1/auth/recovery-link",
        { body: { email, ...proofBody(proof) } },
        proofOptions(proof),
      ),
    );
  },

  checkUsername(
    username: string,
    signal?: AbortSignal,
  ): Promise<UsernameAvailability> {
    const query = new URLSearchParams({
      username: username.trim().toLowerCase(),
    });
    return request({
      method: "GET",
      path: `/v1/auth/username-available?${query}`,
      signal,
      allowRefresh: false,
    }) as Promise<UsernameAvailability>;
  },

  getMe(): Promise<AuthUser> {
    return call("GET /v1/me");
  },
};
