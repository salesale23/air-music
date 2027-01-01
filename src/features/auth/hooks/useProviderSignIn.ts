import { useCallback, useEffect, useRef, useState } from "react";
import { getAuthSession, type ConnectionProvider } from "@/shared/api";
import { useAuthStore } from "../store/authStore";

export const PROVIDER_NAMES: Record<ConnectionProvider, string> = {
  google: "Google",
  discord: "Discord",
};

export type ProviderSignInError =
  | "cancelled"
  | "expired"
  | "failed"
  | "not_configured"
  | "blocked"
  | "offline"
  | "invalid_client"
  | "network";

export interface PendingLink {
  provider: ConnectionProvider;
  email: string;
  hasPassword: boolean;
  canTakeOver: boolean;
}

export interface PendingSignUp {
  provider: ConnectionProvider;
  emailHint: string | null;
}

export function describeProviderSignInError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function authBridge() {
  return typeof window !== "undefined"
    ? window.airElectron?.supabaseAuth
    : undefined;
}

export function useProviderSignIn(onSignedIn: () => void) {
  const [starting, setStarting] = useState<ConnectionProvider | null>(null);
  const [waitingFor, setWaitingFor] = useState<ConnectionProvider | null>(null);
  const [error, setError] = useState<ProviderSignInError | null>(null);
  const attemptRef = useRef(false);
  const signedIn = useRef(onSignedIn);
  signedIn.current = onSignedIn;

  const cancel = useCallback(() => {
    const bridge = authBridge();
    attemptRef.current = false;
    void bridge?.cancelSignIn().catch(() => undefined);
    setWaitingFor(null);
    setStarting(null);
    setError(null);
  }, []);

  const start = useCallback(async (provider: ConnectionProvider) => {
    const bridge = authBridge();
    if (!bridge?.startProviderSignIn && !bridge?.startDiscordSignIn) {
      setError("not_configured");
      return;
    }
    if (attemptRef.current) {
      await bridge?.cancelSignIn().catch(() => undefined);
      attemptRef.current = false;
    }
    setStarting(provider);
    setWaitingFor(provider);
    setError(null);
    attemptRef.current = true;
    try {
      const r = bridge?.startProviderSignIn
        ? await bridge.startProviderSignIn(provider)
        : await bridge!.startDiscordSignIn!();
      if (!r.ok) {
        const cancelled = /cancel/i.test(r.error ?? "");
        if (!cancelled) { setError("failed"); console.error("[Auth:supabase] sign-in failed:", r.error); }
        return;
      }
      const s = useAuthStore.getState();
      const session = getAuthSession();
      if (session?.user) {
        useAuthStore.setState({ status: "authenticated", user: session.user });
        signedIn.current();
      } else if (s.status === "authenticated") {
        signedIn.current();
      }
    } catch (err) {
      console.error("[Auth:supabase] sign-in failed:", err);
      setError("failed");
    } finally {
      attemptRef.current = false;
      setStarting(null);
      setWaitingFor(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (!attemptRef.current) return;
      attemptRef.current = false;
      const bridge = authBridge();
      void bridge?.cancelSignIn().catch(() => undefined);
    };
  }, []);

  const link: PendingLink | null = null;
  const signUp: PendingSignUp | null = null;
  const connect = useCallback(async () => undefined, []);
  const finishSignUp = useCallback(async () => undefined, []);

  return { waitingFor, link, signUp, finishSignUp, starting, error, start, connect, cancel };
}
