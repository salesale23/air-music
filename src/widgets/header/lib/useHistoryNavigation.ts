import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

interface RouterHistoryState {
  idx?: number;
}

// Step deltas for moving through the router history.
const BACK_STEP = -1;
const FORWARD_STEP = 1;

function readHistoryIndex(): number {
  const state: RouterHistoryState | null = window.history.state;
  return state?.idx ?? 0;
}

export function useHistoryNavigation() {
  useLocation();
  const navigate = useNavigate();
  const historyIndex = readHistoryIndex();
  const historyLength = window.history.length;
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < historyLength - 1;

  const goBack = useCallback(() => navigate(BACK_STEP), [navigate]);
  const goForward = useCallback(() => navigate(FORWARD_STEP), [navigate]);

  return { canGoBack, canGoForward, goBack, goForward };
}
