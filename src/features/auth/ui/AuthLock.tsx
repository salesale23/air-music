import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { getAuthSession } from "@/shared/api";
import AppFrame from "@/features/navigation/ui/AppFrame";
import { useWindowState } from "@/features/navigation/hooks/useWindowState";

export function AuthLock({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const status = useAuthStore((state) => state.status);
  const initialize = useAuthStore((state) => state.initialize);
  // keeps the body's outer padding in step with maximize / fullscreen on every screen,
  // including login and the startup spinner (the app frame mounts its own copy too)
  const { isEdgeToEdge } = useWindowState();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    // A session can also arrive without a caller waiting on it (OAuth finished in the
    // browser, or an email confirmation / recovery link): adopt it, or drop back to
    // signed out when main reports the session is gone.
    const syncSession = () => {
      const session = getAuthSession();
      if (!session?.user) {
        void initialize();
        return;
      }
      const current = useAuthStore.getState();
      if (current.status !== "authenticated" || current.user?.id !== session.user.id) {
        useAuthStore.setState({ status: "authenticated", user: session.user });
      }
    };
    window.addEventListener("auth:changed", syncSession);
    return () => window.removeEventListener("auth:changed", syncSession);
  }, [initialize]);

  const needsLogin = status === "anonymous" && pathname !== "/login";
  const needsHome = status === "authenticated" && pathname === "/login";

  useEffect(() => {
    if (needsLogin) navigate("/login", { replace: true });
    if (needsHome) navigate("/", { replace: true });
  }, [pathname, navigate, needsLogin, needsHome]);

  if (status === "initializing" || needsLogin || needsHome) {
    return (
      <div
        className={`h-full w-full bg-bg-canvas ${isEdgeToEdge ? "rounded-none" : "rounded-item"}`}
      />
    );
  }

  return pathname === "/login" ? children : <AppFrame>{children}</AppFrame>;
}

export default AuthLock;
