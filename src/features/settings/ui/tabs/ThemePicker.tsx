import {
  useLayoutEffect as useMeasureLayoutEffect,
  useRef as useElementRef,
  useState as useNumericState,
} from "react";
import { cn as mergeClasses } from "@/shared/lib";

export type ThemeMode = "light" | "dark" | "system";

type PreviewPalette = {
  windowBg: string;
  panelBg: string;
  itemBg: string;
  dotColor: string;
  leadColor: string;
};

type PreviewFlags = {
  dark: boolean;
  picked: boolean;
};

type PaletteSet = {
  idle: PreviewPalette;
  picked: PreviewPalette;
};

// Static swatches keep each preview on its own theme; the selected card uses the stronger contrast set.
const PREVIEW_PALETTES: Record<"light" | "dark", PaletteSet> = {
  dark: {
    idle: {
      windowBg: "#0f0f10",
      panelBg: "#171718",
      itemBg: "#252527",
      dotColor: "#2c2c2f",
      leadColor: "#5a5a5e",
    },
    picked: {
      windowBg: "#0b0b0c",
      panelBg: "#1a1a1b",
      itemBg: "#36363a",
      dotColor: "#404044",
      leadColor: "#ededef",
    },
  },
  light: {
    idle: {
      windowBg: "#f4f4f5",
      panelBg: "#ffffff",
      itemBg: "#ececee",
      dotColor: "#e0e0e3",
      leadColor: "#c2c2c7",
    },
    picked: {
      windowBg: "#eeeef0",
      panelBg: "#ffffff",
      itemBg: "#dcdce0",
      dotColor: "#cfcfd4",
      leadColor: "#3f3f46",
    },
  },
};

const FADE_CLASS = "transition-colors duration-200";
const PANEL_CLASS = "flex flex-1 flex-col gap-[7px] rounded-[7px] p-[8px]";
const LEAD_BAR_CLASS = "h-[7px] w-[40%] shrink-0 rounded-full";
const PAGE_ITEM_CLASS = "rounded-[5px]";
const DOT_CLASS = "size-[7px] rounded-full";
const GROUP_ROLE = "radiogroup";
const OPTION_ROLE = "radio";
const BUTTON_TYPE = "button";
const MINI_PLAYER_CLASS =
  "flex h-[20px] shrink-0 items-center gap-[6px] rounded-[6px] px-[5px]";
// Redesign look (rd tokens): a surface-container tile holding a small window preview and its
// label; the chosen tile gets a 2px accent border (1px border + 1px accent ring so nothing shifts).
const FRAME_BASE_CLASS =
  "block w-full rounded-rd-lg border bg-rd-surface-container p-gutter-sm transition-colors duration-200 group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-rd-accent";
const FRAME_ACTIVE_CLASS = "border-rd-accent ring-1 ring-rd-accent";
const FRAME_IDLE_CLASS =
  "border-rd-outline-variant group-hover:border-rd-outline";
const PREVIEW_BOX_CLASS =
  "relative block h-14 w-full overflow-hidden rounded-rd-sm border border-rd-outline-variant";
const LABEL_BASE_CLASS =
  "px-gutter-xs font-rd-display text-rd-label-sm transition-colors duration-200";
const LABEL_ACTIVE_CLASS = "text-rd-on-surface";
const LABEL_IDLE_CLASS = "text-rd-on-surface-variant";

// A rough sketch of the app window: narrow sidebar, page panel and the mini player along the bottom.
function MiniWindowPreview({ dark, picked }: PreviewFlags) {
  const paletteSet = PREVIEW_PALETTES[dark ? "dark" : "light"];
  const swatch = paletteSet[picked ? "picked" : "idle"];
  return (
    <span
      aria-hidden={true}
      className={mergeClasses(
        "absolute inset-0 flex gap-[5px] p-[5px]",
        FADE_CLASS,
      )}
      style={{ background: swatch.windowBg }}
    >
      <span
        className={mergeClasses(
          "flex w-[9%] flex-col items-center gap-[8px] py-[6px]",
        )}
      >
        {[0, 1, 2].map((dotIndex) => (
          <span
            key={dotIndex}
            className={mergeClasses(DOT_CLASS, FADE_CLASS)}
            style={{
              background: dotIndex === 0 ? swatch.leadColor : swatch.dotColor,
            }}
          />
        ))}
        <span
          className={mergeClasses(
            "mt-auto size-[7px] rounded-full",
            FADE_CLASS,
          )}
          style={{ background: swatch.dotColor }}
        />
      </span>
      <span className={mergeClasses("flex min-w-0 flex-1 flex-col gap-[5px]")}>
        <span
          className={mergeClasses(PANEL_CLASS, FADE_CLASS)}
          style={{ background: swatch.panelBg }}
        >
          <span
            className={mergeClasses(LEAD_BAR_CLASS, FADE_CLASS)}
            style={{
              background: picked ? swatch.leadColor : swatch.dotColor,
            }}
          />
          <span className={mergeClasses("grid flex-1 grid-cols-3 gap-[6px]")}>
            {[0, 1, 2].map((cellIndex) => (
              <span
                key={cellIndex}
                className={mergeClasses(PAGE_ITEM_CLASS, FADE_CLASS)}
                style={{ background: swatch.itemBg }}
              />
            ))}
          </span>
        </span>
        <span
          className={mergeClasses(MINI_PLAYER_CLASS, FADE_CLASS)}
          style={{ background: swatch.panelBg }}
        >
          <span
            className={mergeClasses("size-[11px] rounded-[3px]", FADE_CLASS)}
            style={{ background: swatch.itemBg }}
          />
          <span
            className={mergeClasses("h-[5px] flex-1 rounded-full", FADE_CLASS)}
            style={{ background: swatch.dotColor }}
          />
        </span>
      </span>
    </span>
  );
}

// Light sits on the left and dark on the right. The split lands on a whole pixel so no light seam shows.
function DualThemePreview({ picked }: { picked: boolean }) {
  const containerRef = useElementRef<HTMLSpanElement>(null);
  const [measuredWidth, setMeasuredWidth] = useNumericState(0);

  useMeasureLayoutEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const syncWidth = () =>
      setMeasuredWidth(node.getBoundingClientRect().width);
    syncWidth();
    const widthWatcher = new ResizeObserver(syncWidth);
    widthWatcher.observe(node);
    return () => widthWatcher.disconnect();
  }, []);

  const splitX = Math.round(measuredWidth / 2);
  return (
    <span ref={containerRef} className={mergeClasses("absolute inset-0")}>
      <span
        className={mergeClasses("absolute inset-y-0 left-0 overflow-hidden")}
        style={{ width: splitX }}
      >
        <span
          className={mergeClasses("absolute inset-y-0 left-0")}
          style={{ width: measuredWidth }}
        >
          <MiniWindowPreview dark={false} picked={picked} />
        </span>
      </span>
      <span
        className={mergeClasses("absolute inset-y-0 right-0 overflow-hidden")}
        style={{ left: splitX }}
      >
        <span
          className={mergeClasses("absolute inset-y-0")}
          style={{ left: -splitX, width: measuredWidth }}
        >
          <MiniWindowPreview dark picked={picked} />
        </span>
      </span>
    </span>
  );
}

function ModePreview({ mode, picked }: { mode: ThemeMode; picked: boolean }) {
  if (mode === "system") return <DualThemePreview picked={picked} />;
  return <MiniWindowPreview dark={mode === "dark"} picked={picked} />;
}

type ThemeChoice = { value: ThemeMode; label: string };

type ThemePickerProps = {
  value: ThemeMode;
  options: readonly ThemeChoice[];
  onChange: (nextMode: ThemeMode) => void;
  label: string;
};

export const ThemePicker = ({
  value,
  options,
  onChange,
  label: groupLabel,
}: ThemePickerProps) => {
  return (
    <div
      role={GROUP_ROLE}
      aria-label={groupLabel}
      className={mergeClasses("grid grid-cols-3 gap-gutter-md")}
    >
      {options.map((entry) => {
        const isActive = entry.value === value;
        return (
          <button
            key={entry.value}
            type={BUTTON_TYPE}
            role={OPTION_ROLE}
            aria-checked={isActive}
            onClick={() => onChange(entry.value)}
            className={mergeClasses(
              "group flex cursor-pointer flex-col gap-[10px] border-0 bg-transparent p-0 text-left outline-none",
            )}
          >
            {/* thick translucent frame around the window */}
            <span
              className={mergeClasses(
                FRAME_BASE_CLASS,
                isActive ? FRAME_ACTIVE_CLASS : FRAME_IDLE_CLASS,
              )}
            >
              <span className={PREVIEW_BOX_CLASS}>
                <ModePreview mode={entry.value} picked={isActive} />
              </span>
            </span>
            <span
              className={mergeClasses(
                LABEL_BASE_CLASS,
                isActive ? LABEL_ACTIVE_CLASS : LABEL_IDLE_CLASS,
              )}
            >
              {entry.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
