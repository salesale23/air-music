import { motion } from "framer-motion";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { ISLAND_SURFACE, useWindowAnimationStore } from "@/shared/ui";
import { useWindowState } from "../hooks/useWindowState";
import { CloseIcon, MaximizeIcon, MinimizeIcon } from "./WindowControlIcons";

export const WINDOW_CONTROLS_LAYOUT_ID = "window-controls-pill";
export const WINDOW_CONTROLS_MORPH = {
  duration: 0.28,
  ease: [0.22, 1, 0.36, 1],
} as const;

export interface WindowControlsProps {
  className?: string;
  variant?: "default" | "glass" | "island";
  style?: React.CSSProperties;
  isFullscreen?: boolean;
  embedded?: boolean;
  bare?: boolean;
  /** "rd" paints the bare buttons with the redesign tokens (top command bar) */
  tone?: "legacy" | "rd";
}

// the window goes away right under the cursor (minimize / into the overlay), so
// chromium never sees the pointer leave and the button keeps its hover look when the
// window comes back. while this flag is on the control buttons drop their hover
// highlight; it clears on the first real mouse move after the window is back.
function suppressStaleHover() {
  const root = document.documentElement;
  root.setAttribute("data-hover-reset", "");
  (document.activeElement as HTMLElement | null)?.blur?.();

  let left = false;
  const clear = () => root.removeAttribute("data-hover-reset");
  const onBlur = () => {
    left = true;
  };
  const onVisibility = () => {
    if (document.hidden) onBlur();
    else onFocus();
  };
  const finish = () => {
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", clear, { once: true });
  };
  const onFocus = () => {
    if (left) finish();
  };

  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisibility);
}

const BUTTON_BASE =
  "flex items-center justify-center rounded-control border-0 bg-transparent p-0 cursor-pointer select-none pointer-events-auto transition-[background-color,color,opacity] duration-150 active:scale-95 w-[26px] h-[26px]";

export default function WindowControls({
  className = "",
  style,
  embedded = false,
  bare = false,
  isFullscreen = false,
  tone = "legacy",
}: WindowControlsProps) {
  const { t } = useTranslation();
  const { isFullScreen, isMaximized, usesNativeControls } = useWindowState();

  const hyprland = window.airElectron?.isHyprland ?? false;
  // macos fullscreen spaces and hyprland tiling wm prohibit/ignore minimizing
  const minimizeLocked = isFullScreen || hyprland;

  // the minimize overlay is built on demand; heading for the controls gives it a
  // head start so it is ready by the time the window actually goes down
  const warmOverlay = () => {
    if (!minimizeLocked) window.airElectron?.warmOverlay?.();
  };

  const handleMinimize = () => {
    if (minimizeLocked) return;
    suppressStaleHover();
    useWindowAnimationStore.getState().triggerMinimize();
  };

  const handleMaximize = () => {
    window.airElectron?.toggleMaximize();
  };

  const handleClose = () => {
    useWindowAnimationStore.getState().triggerClose();
  };

  if (usesNativeControls) return null;

  const onDarkGlass = isFullscreen || !bare;
  const buttonClass = cn(
    BUTTON_BASE,
    onDarkGlass
      ? "text-white opacity-70 hover:opacity-100 hover:bg-white/12"
      : "text-text-primary opacity-70 hover:opacity-100 hover:bg-fill-hover",
    tone === "rd" &&
      !onDarkGlass &&
      "rounded-rd-md text-rd-on-surface-variant opacity-100 hover:bg-rd-surface-high hover:text-rd-on-surface",
  );
  const maximizeLabel = isFullScreen
    ? t("common.exitFullscreen")
    : isMaximized
      ? t("common.restore")
      : t("common.maximize");

  const buttons = (
    <>
      <button
        type="button"
        onClick={minimizeLocked ? undefined : handleMinimize}
        onPointerEnter={warmOverlay}
        disabled={minimizeLocked}
        aria-disabled={minimizeLocked}
        data-no-tooltip="true"
        className={cn(
          buttonClass,
          minimizeLocked &&
            "!opacity-25 cursor-not-allowed pointer-events-none",
        )}
        aria-label={t("common.minimize")}
      >
        <MinimizeIcon />
      </button>

      <button
        type="button"
        onClick={handleMaximize}
        data-no-tooltip="true"
        className={buttonClass}
        aria-label={maximizeLabel}
      >
        <MaximizeIcon isMaximized={isMaximized || isFullScreen} />
      </button>

      <button
        type="button"
        onClick={handleClose}
        data-no-tooltip="true"
        className={cn(buttonClass, "hover:!bg-[#E81123] hover:!text-white")}
        aria-label={t("common.close")}
      >
        <CloseIcon />
      </button>
    </>
  );

  if (bare) {
    return buttons;
  }

  const capsule = (
    <motion.div
      layoutId={
        isFullscreen && embedded ? WINDOW_CONTROLS_LAYOUT_ID : undefined
      }
      transition={WINDOW_CONTROLS_MORPH}
      data-no-window-drag
      data-window-controls
      data-no-tooltip="true"
      onPointerEnter={warmOverlay}
      className={cn(
        ISLAND_SURFACE,
        "flex h-[32px] items-center gap-[2px] px-[3px] select-none pointer-events-auto",
      )}
    >
      {buttons}
    </motion.div>
  );

  if (embedded) {
    return capsule;
  }

  return (
    <div
      style={style}
      className={cn(
        "absolute top-[6px] right-[6px] z-[62] flex items-center justify-end pointer-events-none select-none",
        className,
      )}
    >
      {capsule}
    </div>
  );
}
