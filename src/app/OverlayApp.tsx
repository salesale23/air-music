import { ThemeProvider } from "next-themes";
import GlobalTooltip from "@/shared/ui/GlobalTooltip";
import { OverlayPlayer } from "@/features/overlay/ui/OverlayPlayer";
import { getAuthSession } from "@/shared/api/auth-session";
import "./globals.css";

// Theme provider tokens: the overlay always renders with the dark palette.
const THEME_ATTRIBUTE = "data-theme";
const DARK_THEME = "dark";
const SYSTEM_THEME_ENABLED = false;

export default function OverlayApp() {
  const session = getAuthSession();
  if (!session) {
    window.airElectron?.closeOverlay?.();
    return null;
  }

  return (
    <ThemeProvider
      attribute={THEME_ATTRIBUTE}
      defaultTheme={DARK_THEME}
      enableSystem={SYSTEM_THEME_ENABLED}
      forcedTheme={DARK_THEME}
    >
      <GlobalTooltip />
      <OverlayPlayer />
    </ThemeProvider>
  );
}
