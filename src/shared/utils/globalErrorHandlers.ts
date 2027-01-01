import { log } from "./logger";

export interface GlobalErrorHandlerOptions {
  onError?: (event: ErrorEvent) => void;
  onUnhandledRejection?: (event: PromiseRejectionEvent) => void;
}

interface InstalledHandlers {
  handleError: (event: ErrorEvent) => void;
  handleUnhandledRejection: (event: PromiseRejectionEvent) => void;
  teardown: () => void;
}

let installed: InstalledHandlers | null = null;

function describeRejection(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  try {
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return String(reason);
  }
}

/**
 * Installs window error / unhandled-rejection listeners for the renderer.
 * Idempotent: later calls return the same teardown and ignore new options.
 */
export function initGlobalErrorHandlers(options?: GlobalErrorHandlerOptions): () => void {
  if (typeof window === "undefined") return () => {};
  if (installed) return installed.teardown;

  const handleError = (event: ErrorEvent) => {
    const where = `${event.filename || "unknown file"}:${event.lineno || 0}:${event.colno || 0}`;
    const message = event.message || event.error?.message || "Unknown error";
    log("red", "UncaughtError", `${message} (${where})`, event.error ?? event);
    options?.onError?.(event);
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    log("red", "UnhandledRejection", `Unhandled Promise Rejection: ${describeRejection(event.reason)}`, event.reason);
    options?.onUnhandledRejection?.(event);
  };

  window.addEventListener("error", handleError);
  window.addEventListener("unhandledrejection", handleUnhandledRejection);

  const teardown = () => {
    window.removeEventListener("error", handleError);
    window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    if (installed?.teardown === teardown) installed = null;
  };
  installed = { handleError, handleUnhandledRejection, teardown };
  return teardown;
}