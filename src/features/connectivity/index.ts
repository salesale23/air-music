// Public connectivity API: stores, failure helpers, engine controls and UI.

// Connectivity store
export {
  useConnectivityStore,
  recordConnectivityFailure,
} from "./store/connectivityStore";
export type { FailureEntry } from "./store/connectivityStore";

// Failure classification helpers
export {
  isConnectivityFailure,
  isPlaybackPath,
  statusOf,
  stripQuery,
} from "./lib/failureKind";

// Connection issue UI
export { default as ConnectionIssueModal } from "./ui/ConnectionIssueModal";
export { default as SidebarStatusBadge } from "./ui/SidebarStatusBadge";

// Connection status store
export {
  useConnectionStatusStore,
  connectionToastsMuted,
} from "./store/connectionStatusStore";

// Connection controller
export {
  initConnectivity,
  noteYoutubeTrouble,
  retryConnection,
} from "./engine/connectionController";

// Issue types
export type { ConnectionIssue, IssueGroup } from "./lib/classify";
