import { useAuthStore } from "@/features/auth";

/** signed-in account id, or null while signed out / still loading */
export function useSignedInUserId(): string | null {
  return useAuthStore((state) => {
    if (state.status !== "authenticated") return null;
    return state.user?.id ?? null;
  });
}
