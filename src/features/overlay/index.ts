// Overlay feature surface: contracts, settings store, shortcut helpers and UI.
import { useOverlaySync } from "./hooks/useOverlaySync";
import { OverlayPlayer } from "./ui/OverlayPlayer";
import { PixelMascot } from "./ui/PixelMascot";

export * from "./contracts";
export * from "./store/overlaySettingsStore";
export * from "./lib/shortcutUtils";

export { useOverlaySync, OverlayPlayer, PixelMascot };
