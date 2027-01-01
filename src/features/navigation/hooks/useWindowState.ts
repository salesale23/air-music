import { useEffect, useState } from "react";
import type { WindowState } from "../../../../electron/preload";

export interface WindowStateHookResult {
  isMaximized: boolean;
  isFullScreen: boolean;
  isEdgeToEdge: boolean;
  usesNativeControls: boolean;
}

let f11Guards = 0;
let edgeToEdgeOwners = 0;

function toggleLinuxFullscreen(): void {
  void window.airElectron?.toggleFullScreen?.();
}

const swallowF11 = (event: KeyboardEvent): void => {
  if (event.key !== "F11") return;
  // Chromium's own F11 binding fullscreens the window outside our state sync,
  // so it stays swallowed on every platform. Linux gets the standard desktop
  // behavior wired back through the same IPC the window controls use.
  event.preventDefault();
  if (event.repeat) return;
  if (window.airElectron?.platform === "linux") toggleLinuxFullscreen();
};

function domRequestsFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  if (document.fullscreenElement) return true;
  return window.matchMedia?.("(display-mode: fullscreen)")?.matches ?? false;
}

function applyBodyEdgeToEdge(edge: boolean): void {
  if (typeof document === "undefined") return;
  const { body } = document;
  body.classList.toggle("p-0", edge);
  body.classList.toggle("p-1", !edge);
  if (edge) body.setAttribute("data-edge-to-edge", "true");
  else body.removeAttribute("data-edge-to-edge");
}

function guardF11(): void {
  if (f11Guards === 0 && typeof window !== "undefined") {
    window.addEventListener("keydown", swallowF11);
  }
  f11Guards += 1;
}

function releaseF11(): void {
  f11Guards -= 1;
  if (f11Guards === 0 && typeof window !== "undefined") {
    window.removeEventListener("keydown", swallowF11);
  }
}

/** follow the browser's own fullscreen events; returns the cleanup */
function watchDomFullscreen(onChange: () => void): () => void {
  document.addEventListener("fullscreenchange", onChange);
  window.addEventListener("resize", onChange);
  const mediaQuery = window.matchMedia?.("(display-mode: fullscreen)");
  mediaQuery?.addEventListener?.("change", onChange);
  return () => {
    document.removeEventListener("fullscreenchange", onChange);
    window.removeEventListener("resize", onChange);
    mediaQuery?.removeEventListener?.("change", onChange);
  };
}

export function useWindowState(): WindowStateHookResult {
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const isEdgeToEdge = isMaximized || isFullScreen;

  useEffect(() => {
    edgeToEdgeOwners += 1;
    applyBodyEdgeToEdge(isEdgeToEdge);

    return () => {
      edgeToEdgeOwners -= 1;
      if (edgeToEdgeOwners === 0) applyBodyEdgeToEdge(false);
    };
  }, [isEdgeToEdge]);

  useEffect(() => {
    let live = true;
    let generation = 0;

    /** only a boolean answer to the newest query counts: a push event bumps the generation */
    const accept = (
      gen: number,
      value: unknown,
      commit: (next: boolean) => void,
    ): void => {
      if (live && gen === generation && typeof value === "boolean") {
        commit(value);
      }
    };

    const promoteDomFullscreen = (): boolean => {
      const dom = domRequestsFullscreen();
      if (dom) setIsFullScreen(true);
      return dom;
    };

    const queryFullScreen = (gen: number, keepDom: boolean): void => {
      window.airElectron
        ?.isFullScreen?.()
        .then((value) =>
          accept(gen, value, (next) => setIsFullScreen(keepDom || next)),
        )
        .catch(() => undefined);
    };

    guardF11();

    // Browser-only fullscreen fallback
    if (!window.airElectron) {
      const sync = () => {
        if (live) setIsFullScreen(domRequestsFullscreen());
      };
      sync();
      const stopWatching = watchDomFullscreen(sync);
      return () => {
        live = false;
        releaseF11();
        stopWatching();
      };
    }

    // Hydrate initial os window state from electron
    const bootGen = generation;
    window.airElectron
      .isFullScreen?.()
      .then((value) => accept(bootGen, value, setIsFullScreen))
      .catch(() => undefined);
    window.airElectron
      .isMaximized?.()
      .then((value) => accept(bootGen, value, setIsMaximized))
      .catch(() => undefined);

    // Live sync across os fullscreen transitions & maximize toggles
    const unsubscribe = window.airElectron.onWindowStateChange?.(
      (state: WindowState) => {
        if (!live || !state) return;
        generation += 1;
        setIsFullScreen(Boolean(state.isFullScreen));
        setIsMaximized(Boolean(state.isMaximized));
      },
    );

    // Fallback sync on window resize for compositors (e.g. Wayland)
    const onResize = () => {
      if (!live) return;
      const dom = promoteDomFullscreen();
      const gen = generation;
      window.airElectron
        ?.isMaximized?.()
        .then((value) => accept(gen, value, setIsMaximized))
        .catch(() => undefined);
      queryFullScreen(gen, dom);
    };

    const onFullscreenChange = () => {
      if (!live) return;
      if (promoteDomFullscreen()) return;
      queryFullScreen(generation, false);
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      live = false;
      releaseF11();
      unsubscribe?.();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  return {
    isMaximized,
    isFullScreen,
    isEdgeToEdge,
    usesNativeControls:
      isFullScreen && window.airElectron?.platform === "darwin",
  };
}

export default useWindowState;
