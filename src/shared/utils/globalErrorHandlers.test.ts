import { afterEach, describe, expect, it, vi } from "vitest";
import { initGlobalErrorHandlers as installHandlers } from "./globalErrorHandlers";

const SUITE = "initGlobalErrorHandlers";
const TITLE_WINDOW_ERROR = "handles and logs window error events";
const TITLE_REJECTION = "handles and logs window unhandledrejection events";
const TITLE_CLEANUP = "cleans up listeners when cleanup function is invoked";
const SCRIPT_ERROR = "Test unhandled script error";
const ASYNC_ERROR = "Async promise failed";
const CLEANUP_ERROR = "Another error after cleanup";

describe(SUITE, () => {
  let teardown: (() => void) | null = null;

  afterEach(() => {
    if (teardown) {
      teardown();
      teardown = null;
    }
  });

  it(TITLE_WINDOW_ERROR, () => {
    const errorSpy = vi.fn();
    teardown = installHandlers({ onError: errorSpy });

    const windowError = new ErrorEvent("error", {
      message: SCRIPT_ERROR,
      filename: "test.js",
      lineno: 42,
      colno: 10,
      error: new Error(SCRIPT_ERROR),
    });

    window.dispatchEvent(windowError);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(windowError);
  });

  it(TITLE_REJECTION, () => {
    const rejectionSpy = vi.fn();
    teardown = installHandlers({
      onUnhandledRejection: rejectionSpy,
    });

    const rejection = new CustomEvent("unhandledrejection", {
      detail: { reason: new Error(ASYNC_ERROR) },
    }) as any;
    rejection.reason = new Error(ASYNC_ERROR);

    window.dispatchEvent(rejection);

    expect(rejectionSpy).toHaveBeenCalledTimes(1);
    expect(rejectionSpy).toHaveBeenCalledWith(rejection);
  });

  it(TITLE_CLEANUP, () => {
    const errorSpy = vi.fn();
    teardown = installHandlers({ onError: errorSpy });

    teardown();
    teardown = null;

    const cleanupEvent = new ErrorEvent("error", {
      message: CLEANUP_ERROR,
    });
    window.dispatchEvent(cleanupEvent);

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
