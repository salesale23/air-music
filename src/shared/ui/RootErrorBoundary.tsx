import { Component, type ErrorInfo, type ReactNode } from "react";
import { log } from "@/shared/utils/logger";
import RootErrorFallback from "./RootErrorFallback";

export interface FallbackProps {
  error: Error;
  errorInfo: ErrorInfo | null;
  resetErrorBoundary: () => void;
}

export interface RootErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode | ((props: FallbackProps) => ReactNode);
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  onReset?: () => void;
}

interface RootErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

const HEALTHY: RootErrorBoundaryState = {
  hasError: false,
  error: null,
  errorInfo: null,
};

/** picks the caller's fallback (function or node) or the app-wide error screen */
function fallbackView(
  props: RootErrorBoundaryProps,
  error: Error,
  errorInfo: ErrorInfo | null,
  reset: () => void,
): ReactNode {
  const { fallback } = props;
  if (typeof fallback === "function") {
    return fallback({ error, errorInfo, resetErrorBoundary: reset });
  }
  if (fallback) return fallback;
  return (
    <RootErrorFallback error={error} errorInfo={errorInfo} onReset={reset} />
  );
}

export class RootErrorBoundary extends Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = { ...HEALTHY };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return { hasError: true, error, errorInfo: null };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });

    log(
      "red",
      "RootErrorBoundary",
      `Uncaught React rendering error: ${error.message}`,
      error,
      errorInfo.componentStack,
    );

    this.props.onError?.(error, errorInfo);
  }

  resetErrorBoundary = (): void => {
    this.props.onReset?.();
    this.setState({ ...HEALTHY });
  };

  override render(): ReactNode {
    const { error, hasError, errorInfo } = this.state;
    if (hasError && error) {
      return fallbackView(
        this.props,
        error,
        errorInfo,
        this.resetErrorBoundary,
      );
    }
    return this.props.children;
  }
}

export default RootErrorBoundary;
