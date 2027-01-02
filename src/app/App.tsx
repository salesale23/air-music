import { HashRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { MotionConfig } from "framer-motion";
import {
  ToastProvider,
  AppleEmojiProvider,
  RootErrorBoundary,
  GlobalTooltip,
  WindowAnimationContainer,
  OverlayScrollbar,
} from "@/shared/ui";
import { useWindowDrag } from "@/shared/hooks";
import { useAppIconSync } from "@/features/player";
import { I18nProvider } from "@/languages";
import { AuthLock } from "@/features/auth";
import { CoverSwRegistrar } from "@/features/covers";
import { useTouchBarSync } from "@/features/touchbar";
import { useOverlaySync } from "@/features/overlay";
import { useDiscordLinkWarmup, useDiscordSync } from "@/features/discord";
import { AppRoutes } from "./routes";
import DeeplinkHandler from "./DeeplinkHandler";
import LinuxResizeHandles from "@/features/navigation/ui/LinuxResizeHandles";
import EnvironmentWarning from "./EnvironmentWarning";
import { ConnectionIssueModal } from "@/features/connectivity";
import { HumanCheckNotice } from "@/features/human-check";
import { useThemeCustomizationSync } from "@/features/settings";
import { useAnimationsEnabled } from "@/shared/lib/animations";
import "./globals.css";

function useAllSyncHooks() {
  useAppIconSync();
  useThemeCustomizationSync();
  useTouchBarSync();
  useOverlaySync();
  useDiscordSync();
  useDiscordLinkWarmup();
}

function FeaturesSync() {
  useAllSyncHooks();
  return null;
}

export default function App() {
  useWindowDrag();
  const animationsOn = useAnimationsEnabled();

  return (
    <HashRouter>
      {/* "never": Air plays its own motion even when Windows animations are
          off. Switching the Animations setting off (or low quality mode) uses
          "always" and cuts animations globally through MotionGlobalConfig in
          animations.ts. */}
      <MotionConfig reducedMotion={animationsOn ? "never" : "always"}>
      <LinuxResizeHandles />
      <CoverSwRegistrar />
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="system"
        enableSystem={true}
        disableTransitionOnChange
      >
        <GlobalTooltip />
        <FeaturesSync />
        <AppleEmojiProvider>
          <I18nProvider>
            <ToastProvider>
              <OverlayScrollbar />
              <RootErrorBoundary>
                <WindowAnimationContainer>
                  <DeeplinkHandler />
                  <EnvironmentWarning />
                  <ConnectionIssueModal />
                  <HumanCheckNotice />
                  <AuthLock>
                    <AppRoutes />
                  </AuthLock>
                </WindowAnimationContainer>
              </RootErrorBoundary>
            </ToastProvider>
          </I18nProvider>
        </AppleEmojiProvider>
      </ThemeProvider>
      </MotionConfig>
    </HashRouter>
  );
}
