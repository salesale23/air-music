import React, { useState, useMemo } from "react";
import {
  LuTriangleAlert,
  LuRefreshCw,
  LuRotateCcw,
  LuHouse,
  LuCopy,
  LuCheck,
  LuChevronDown,
  LuChevronUp,
} from "react-icons/lu";
import WindowControls from "@/features/navigation/ui/WindowControls";
import Button from "./Button";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { useWindowDrag } from "@/shared/hooks";
import { APP_VERSION } from "@/shared/config/version";

export interface RootErrorFallbackProps {
  error: Error | null;
  errorInfo?: React.ErrorInfo | null;
  onReset?: () => void;
  onReload?: () => void;
  onGoHome?: () => void;
}

const DETAILS_TOGGLE_CLASS =
  "inline-flex items-center gap-1.5 text-body text-text-tertiary hover:text-text-primary transition-colors border-none bg-transparent cursor-pointer py-1 px-2 rounded-xs";
const ALERT_ROOT_CLASS =
  "relative flex flex-col h-screen w-screen overflow-hidden rounded-item bg-bg-canvas p-1.5 select-none";
const MAIN_PANEL_CLASS =
  "flex-1 flex flex-col items-center justify-center min-h-0 w-full bg-bg-primary rounded-item border border-border-primary/40 p-6 md:p-10 overflow-y-auto";
const CONTENT_COLUMN_CLASS =
  "flex flex-col items-center max-w-[560px] w-full text-center my-auto";
const ICON_BADGE_CLASS =
  "flex items-center justify-center w-14 h-14 rounded-2xl bg-accent-primary/10 text-accent-primary border border-accent-primary/20 mb-5";
const HEADING_CLASS =
  "text-[22px] md:text-[24px] font-[600] text-text-primary tracking-tight m-0 mb-2";
const SUBTITLE_CLASS =
  "text-label text-text-secondary leading-relaxed m-0 mb-6 max-w-[460px]";
const ACTION_ROW_CLASS =
  "flex flex-wrap items-center justify-center gap-2.5 w-full mb-6";
const ACTION_GAP_CLASS = "gap-2";
const DETAILS_ROW_CLASS = "flex items-center justify-center gap-3";
const DETAILS_BOX_CLASS =
  "mt-4 w-full text-left rounded-control border border-border-primary bg-bg-canvas/50 p-4 max-h-[260px] overflow-y-auto";
const DETAILS_HEADER_CLASS = "flex items-center justify-between mb-2";
const DETAILS_LABEL_CLASS =
  "text-[11px] font-semibold uppercase tracking-wider text-text-tertiary";
const ERROR_NAME_CLASS =
  "text-[11px] text-accent-primary font-mono font-medium";
const STACK_TEXT_CLASS =
  "text-caption font-mono text-text-secondary whitespace-pre-wrap break-all leading-relaxed m-0 select-text";
const OK_COLOR_CLASS = "text-green-500";

// Safe translator lookup without relying on React context
function resolveTranslator() {
  try {
    const locale = getStoredLocale();
    return createTranslatorSync(locale);
  } catch {
    return (key: string) => key;
  }
}

export function RootErrorFallback({
  error,
  errorInfo,
  onReset,
  onReload,
  onGoHome,
}: RootErrorFallbackProps) {
  useWindowDrag();
  const [showDetails, setShowDetails] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const t = useMemo(() => resolveTranslator(), []);

  const handleReload = () => {
    if (onReload) {
      onReload();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const handleGoHome = () => {
    if (onGoHome) {
      onGoHome();
    } else if (typeof window !== "undefined") {
      window.location.href = "/";
    }
  };

  const collectErrorDetails = () => {
    const lines: string[] = [
      t("error_screen.report_title"),
      `Time: ${new Date().toISOString()}`,
      `URL: ${typeof window !== "undefined" ? window.location.href : "unknown"}`,
      `User Agent: ${typeof navigator !== "undefined" ? navigator.userAgent : "unknown"}`,
      `App Version: ${APP_VERSION}`,
      "",
      `Error Name: ${error?.name ?? "Error"}`,
      `Error Message: ${error?.message ?? t("error_screen.unknown_error")}`,
    ];

    if (error?.stack) {
      lines.push("", t("error_screen.stack_trace"), error.stack);
    }
    if (errorInfo?.componentStack) {
      lines.push(
        "",
        t("error_screen.component_stack"),
        errorInfo.componentStack,
      );
    }
    return lines.join("\n");
  };
  const errorDetailsString = collectErrorDetails();

  const handleCopy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(errorDetailsString);
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
      }
    } catch (err) {
      console.error("Failed to copy error details to clipboard:", err);
    }
  };

  const titleText = t("error_screen.title");
  const subtitleText = t("error_screen.subtitle");
  const reloadText = t("error_screen.reload");
  const tryAgainText = t("error_screen.try_again");
  const goHomeText = t("error_screen.go_home");
  const copyDetailsText = t("error_screen.copy_details");
  const copiedText = t("error_screen.copied");
  const showDetailsText = t("error_screen.show_details");
  const hideDetailsText = t("error_screen.hide_details");
  const errorDetailsLabel = t("error_screen.error_details");

  return (
    <div role="alert" className={ALERT_ROOT_CLASS}>
      {/* Window Controls */}
      <WindowControls />

      {/* Main Container */}
      <div className={MAIN_PANEL_CLASS}>
        <div className={CONTENT_COLUMN_CLASS}>
          {/* Error Icon Badge */}
          <div className={ICON_BADGE_CLASS}>
            <LuTriangleAlert size={28} />
          </div>

          {/* Title & Subtitle */}
          <h1 className={HEADING_CLASS}>{titleText}</h1>
          <p className={SUBTITLE_CLASS}>{subtitleText}</p>

          {/* Primary Action Buttons */}
          <div className={ACTION_ROW_CLASS}>
            <Button
              variant="primary"
              size="default"
              onClick={handleReload}
              className={ACTION_GAP_CLASS}
            >
              <LuRefreshCw size={15} />
              <span>{reloadText}</span>
            </Button>

            {onReset && (
              <Button
                variant="secondary"
                size="default"
                onClick={onReset}
                className={ACTION_GAP_CLASS}
              >
                <LuRotateCcw size={15} />
                <span>{tryAgainText}</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="default"
              onClick={handleGoHome}
              className={ACTION_GAP_CLASS}
            >
              <LuHouse size={15} />
              <span>{goHomeText}</span>
            </Button>
          </div>

          {/* Details Toggle Button */}
          <div className={DETAILS_ROW_CLASS}>
            <button
              type="button"
              onClick={() => setShowDetails((open) => !open)}
              className={DETAILS_TOGGLE_CLASS}
            >
              <span>{showDetails ? hideDetailsText : showDetailsText}</span>
              {showDetails ? (
                <LuChevronUp size={14} />
              ) : (
                <LuChevronDown size={14} />
              )}
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className={DETAILS_TOGGLE_CLASS}
            >
              {isCopied ? (
                <>
                  <LuCheck size={14} className={OK_COLOR_CLASS} />
                  <span className={OK_COLOR_CLASS}>{copiedText}</span>
                </>
              ) : (
                <>
                  <LuCopy size={14} />
                  <span>{copyDetailsText}</span>
                </>
              )}
            </button>
          </div>

          {/* Collapsible Error Details Box */}
          {showDetails && (
            <div className={DETAILS_BOX_CLASS}>
              <div className={DETAILS_HEADER_CLASS}>
                <span className={DETAILS_LABEL_CLASS}>{errorDetailsLabel}</span>
                <span className={ERROR_NAME_CLASS}>
                  {error?.name || "Error"}
                </span>
              </div>
              <pre className={STACK_TEXT_CLASS}>{errorDetailsString}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default RootErrorFallback;
