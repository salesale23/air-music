// Navigation feature surface: app frame, window controls, drawer and window state.
import AppFrame from "./ui/AppFrame";
import WindowControls from "./ui/WindowControls";
import RightDrawer from "./ui/RightDrawer";
import {
  useWindowState,
  type WindowStateHookResult,
} from "./hooks/useWindowState";

export { AppFrame, WindowControls, RightDrawer, useWindowState };
export type { WindowStateHookResult };
