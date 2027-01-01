// Public auth API: pages, locks, store, hooks and dialogs.

export { default as LoginPage } from "./ui/LoginPage";

export {
  default as AuthLock,
  AuthLock as AuthLockComponent,
} from "./ui/AuthLock";

export { useAuthStore, authErrorMessage } from "./store/authStore";
export type { AuthState, AuthStatus } from "./store/authStore";

export { useProfile } from "./hooks/useProfile";

export { useUsernameAvailability } from "./hooks/useUsernameAvailability";
export type { UsernameStatus } from "./hooks/useUsernameAvailability";

export { SignOutDialog } from "./ui/SignOutDialog";
