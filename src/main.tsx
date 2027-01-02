// Tauri bridge: installs window.airElectron (replaces the Electron preload) before anything else runs.
import "./tauri/bridge";
import React from "react";
import ReactDOM from "react-dom/client";
// Restores the saved low quality preference before either window renders.
import "@/shared/lib/lowQuality";
// Restores the saved Liquid glass preference before the main window renders.
import "@/shared/lib/liquidGlass";
// Restores the saved animations preference before either window renders.
import "@/shared/lib/animations";
import { initGlobalErrorHandlers } from "@/shared/utils/globalErrorHandlers";
import { hydrateScreenCache } from "@/shared/cache/screenCache";
import { applyStoredTheme } from "@/shared/utils/storedTheme";

// Hash prefix and mount node used by the desktop lyrics overlay entry.
const OVERLAY_HASH = "#/overlay";
const ROOT_ELEMENT_ID = "root";

initGlobalErrorHandlers();

const isOverlayWindow = window.location.hash.startsWith(OVERLAY_HASH);

if (!isOverlayWindow) applyStoredTheme();

async function loadOverlayRoot(): Promise<React.ReactElement> {
  const { default: OverlayApp } = await import("./app/OverlayApp");
  return <OverlayApp />;
}

async function loadMainRoot(): Promise<React.ReactElement> {
  const [
    { initMainWindowServices },
    { default: App },
    { default: RootErrorBoundary },
  ] = await Promise.all([
    import("./app/mainWindowServices"),
    import("./app/App"),
    import("@/shared/ui/RootErrorBoundary"),
    hydrateScreenCache(),
  ]);
  initMainWindowServices();
  return (
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  );
}

function loadRoot(): Promise<React.ReactElement> {
  return isOverlayWindow ? loadOverlayRoot() : loadMainRoot();
}

function renderApp(rootElement: HTMLElement): void {
  void loadRoot().then((root) => {
    const tree = <React.StrictMode>{root}</React.StrictMode>;
    ReactDOM.createRoot(rootElement).render(tree);
  });
}

const rootElement = document.getElementById(ROOT_ELEMENT_ID);

if (rootElement) renderApp(rootElement);
