import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CloseCircleFill } from "@mingcute/react";

import { useTranslation } from "@/languages";
import {
  getEnglishKeyFromEvent,
  normalizeShortcutToEnglish,
  getAcceleratorKeycaps,
  isMacPlatform,
  heldModifierLabels,
  acceleratorFromKeyEvent,
} from "../utils/shortcutMatching";
import { useShortcutRecordingGuard } from "../hooks/useShortcutRecordingGuard";
import { useElementSize } from "@/shared/hooks/useElementSize";

const EDGE_INSET = 8;
const ERROR_LINGER_MS = 2500;
const SMOOTH_EASE = [0.32, 0.72, 0, 1] as const;
const WIDTH_TRANSITION =
  "width 220ms cubic-bezier(0.32, 0.72, 0, 1), background-color 200ms ease-out, color 200ms ease-out";
const ENTER_MOTION = { duration: 0.16, ease: SMOOTH_EASE, delay: 0.04 };
const LEAVE_MOTION = { duration: 0.1, ease: "easeOut" } as const;
const PURE_MODIFIERS = new Set(["Control", "Shift", "Alt", "Meta"]);
const FUNCTION_KEY_PATTERN = /^F\d{1,2}$/i;

const TONE_DISABLED = "opacity-50 cursor-not-allowed bg-transparent";
const TONE_IDLE = "bg-transparent";
const TONE_CONFLICT = "bg-rose-700/90 text-white";
const TONE_MODIFIERS = "bg-black/[0.12] text-text-primary dark:bg-black/50";
const TONE_RECORDING = "bg-black/[0.08] text-text-secondary dark:bg-black/40";

interface TooltipPlacement {
  left: number;
  maxWidth?: number;
}

interface TimeoutHandle {
  current: ReturnType<typeof setTimeout> | null;
}

function clearTimer(handle: TimeoutHandle): void {
  const pending = handle.current;
  if (pending === null) return;
  clearTimeout(pending);
  handle.current = null;
}

function horizontalClipBounds(start: HTMLElement): DOMRect {
  const viewport = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
  let cursor = start.parentElement;
  while (cursor && cursor !== document.body) {
    const computed = getComputedStyle(cursor);
    const clipsX = computed.overflowX !== "visible";
    const clipsAll = computed.overflow !== "visible";
    if (clipsX || clipsAll) return cursor.getBoundingClientRect();
    cursor = cursor.parentElement;
  }
  return viewport;
}

export function placeTooltipInside(
  anchorLeft: number,
  tooltipWidth: number,
  bounds: { left: number; right: number },
): TooltipPlacement {
  const floor = bounds.left + EDGE_INSET;
  const ceiling = bounds.right - EDGE_INSET;
  const available = Math.max(0, ceiling - floor);
  const width = Math.min(tooltipWidth, available);
  const furthestLeft = ceiling - width;
  const wanted = anchorLeft > furthestLeft ? furthestLeft : anchorLeft;
  const clamped = Math.max(floor, wanted);
  const tooWide = tooltipWidth > available;
  return {
    left: Math.round(clamped - anchorLeft),
    maxWidth: tooWide ? available : undefined,
  };
}

export interface ShortcutRecorderProps {
  value: string;
  defaultValue: string;
  onChange: (newValue: string) => void;
  onReset: () => void;
  isGlobal?: boolean;
  clearable?: boolean;
  validateCandidate?: (candidate: string) => { conflictWith: string } | null;
  disabled?: boolean;
  isRecording?: boolean;
  onRecordingChange?: (recording: boolean) => void;
}

function toneForState(
  disabled: boolean,
  recording: boolean,
  hasError: boolean,
  hasHeldModifiers: boolean,
): string {
  if (disabled) return TONE_DISABLED;
  if (!recording) return TONE_IDLE;
  if (hasError) return TONE_CONFLICT;
  if (hasHeldModifiers) return TONE_MODIFIERS;
  return TONE_RECORDING;
}

function recorderButtonClass(
  disabled: boolean,
  recording: boolean,
  hasError: boolean,
  hasHeldModifiers: boolean,
): string {
  const tone = toneForState(disabled, recording, hasError, hasHeldModifiers);
  return `relative flex h-[30px] items-center justify-start overflow-hidden rounded-control p-0 border-0 outline-none select-none cursor-pointer ${tone}`;
}

export function ShortcutRecorder({
  value,
  onChange,
  isGlobal = false,
  clearable = false,
  validateCandidate,
  disabled = false,
  isRecording: isRecordingProp,
  onRecordingChange,
}: ShortcutRecorderProps) {
  const { t } = useTranslation();
  const [localActive, setLocalActive] = useState(false);
  const isControlled = isRecordingProp !== undefined;
  const active = isControlled ? isRecordingProp : localActive;

  const updateActive = useCallback(
    (next: boolean | ((current: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(active) : next;
      if (isControlled) {
        onRecordingChange?.(resolved);
      } else {
        setLocalActive(resolved);
      }
    },
    [active, isControlled, onRecordingChange],
  );

  const [heldChips, setHeldChips] = useState<string[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const content = useElementSize<HTMLSpanElement>();
  const [tipPlacement, setTipPlacement] = useState<TooltipPlacement>({
    left: 0,
  });
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keeps Electron global hotkeys suspended while the recorder is active.
  useShortcutRecordingGuard(active);

  // Leaving recording drops chip state and any pending error dismissal.
  useEffect(() => {
    if (active) return;
    setHeldChips([]);
    setErrorText(null);
    clearTimer(errorTimerRef);
  }, [active]);

  useEffect(() => {
    if (!active) return;

    const mac = isMacPlatform();
    const seenCodes = new Set<string>();
    const platformLabels = {
      alt: mac ? "Opt" : "Alt",
      meta: mac ? "Cmd" : "Win",
    };

    const resetChips = () => {
      setHeldChips([]);
      setErrorText(null);
    };

    const stopRecording = () => {
      resetChips();
      updateActive(false);
    };

    const showFailure = (message: string) => {
      setErrorText(message);
      clearTimer(errorTimerRef);
      errorTimerRef.current = setTimeout(() => {
        setErrorText(null);
      }, ERROR_LINGER_MS);
    };

    const showChips = (event: KeyboardEvent) => {
      setHeldChips(heldModifierLabels(event, platformLabels));
    };

    const hasModifierHeld = (event: KeyboardEvent): boolean =>
      Boolean(event.ctrlKey || event.altKey || event.shiftKey || event.metaKey);

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        stopRecording();
        return;
      }

      const modified = hasModifierHeld(event);
      const isDeleteKey = event.key === "Backspace" || event.key === "Delete";
      if (clearable && !modified && isDeleteKey) {
        clearTimer(errorTimerRef);
        stopRecording();
        onChange("");
        return;
      }

      showChips(event);

      if (PURE_MODIFIERS.has(event.key)) return;
      seenCodes.add(event.code || event.key);

      const englishKey = getEnglishKeyFromEvent(event);
      if (!englishKey) return;

      // Global shortcuts need a modifier unless the key is a function key.
      if (isGlobal && !modified && !FUNCTION_KEY_PATTERN.test(englishKey)) {
        showFailure(t("settings.shortcuts.modifier_required"));
        return;
      }

      const candidate = normalizeShortcutToEnglish(
        acceleratorFromKeyEvent(event, englishKey),
      );
      if (!candidate) return;

      const conflict = validateCandidate?.(candidate);
      if (conflict) {
        const fallback =
          t("settings.shortcuts.conflict_error") ||
          `Already used by "${conflict.conflictWith}"`;
        const message = fallback.replace("{action}", conflict.conflictWith);
        showFailure(message);
        return;
      }

      clearTimer(errorTimerRef);
      stopRecording();
      onChange(candidate);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      showChips(event);
      if (!hasModifierHeld(event) || PURE_MODIFIERS.has(event.key)) return;
      // The OS swallowed the keydown when another app owns this combo.
      const codeKey = event.code || event.key;
      if (!seenCodes.has(codeKey)) {
        showFailure(t("settings.shortcuts.taken_by_other_app"));
      }
    };

    const onMouseDown = (event: MouseEvent) => {
      if (isControlled) return;
      const trigger = triggerRef.current;
      if (trigger && !trigger.contains(event.target as Node)) {
        stopRecording();
      }
    };

    const onWindowBlur = () => {
      stopRecording();
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    active,
    isGlobal,
    clearable,
    validateCandidate,
    onChange,
    t,
    isControlled,
    updateActive,
  ]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const tip = tipRef.current;
    if (!active || !errorText || !root || !tip) {
      setTipPlacement({ left: 0 });
      return;
    }
    // Measure the message unconstrained, then restore the styled values.
    const priorMaxWidth = tip.style.maxWidth;
    const priorWhiteSpace = tip.style.whiteSpace;
    tip.style.maxWidth = "none";
    tip.style.whiteSpace = "nowrap";
    const naturalWidth = tip.scrollWidth;
    tip.style.maxWidth = priorMaxWidth;
    tip.style.whiteSpace = priorWhiteSpace;
    const bounds = horizontalClipBounds(root);
    setTipPlacement(
      placeTooltipInside(
        root.getBoundingClientRect().left,
        naturalWidth,
        bounds,
      ),
    );
  }, [active, errorText]);

  const onTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (disabled) return;
    setHeldChips([]);
    setErrorText(null);
    updateActive((wasActive) => !wasActive);
  };

  const hasHeldChips = heldChips.length > 0;
  let recordingKey = "waiting";
  if (errorText) recordingKey = "error";
  else if (hasHeldChips) recordingKey = heldChips.join("+");
  const buttonClassName = recorderButtonClass(
    disabled,
    active,
    Boolean(errorText),
    hasHeldChips,
  );
  const tooltipWrapClass = tipPlacement.maxWidth
    ? "whitespace-normal"
    : "whitespace-nowrap";

  return (
    <div
      ref={rootRef}
      className="relative flex items-center gap-1.5 shrink-0 h-[30px]"
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={onTriggerClick}
        style={{
          width: content.size?.width,
          transition: WIDTH_TRANSITION,
        }}
        className={buttonClassName}
      >
        <span
          ref={content.attach}
          className="inline-flex h-full shrink-0 items-center whitespace-nowrap"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {active ? (
              <motion.span
                key={recordingKey}
                initial={{ opacity: 0, y: -3 }}
                animate={{ opacity: 1, y: 0, transition: ENTER_MOTION }}
                exit={{ opacity: 0, y: 3, transition: LEAVE_MOTION }}
                className="flex h-[30px] items-center gap-[8px] px-[12px] leading-none text-body font-medium"
              >
                {hasHeldChips
                  ? `${heldChips.join(" + ")} + ...`
                  : t("settings.shortcuts.press_keys")}
                {errorText && (
                  <CloseCircleFill size={15} className="shrink-0 opacity-80" />
                )}
              </motion.span>
            ) : (
              <motion.span
                key="display"
                initial={{ opacity: 0, y: -3 }}
                animate={{ opacity: 1, y: 0, transition: ENTER_MOTION }}
                exit={{ opacity: 0, y: 3, transition: LEAVE_MOTION }}
                className="flex items-center gap-1 select-none"
              >
                {value ? (
                  getAcceleratorKeycaps(value).map((chip, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center justify-center min-w-[30px] h-[30px] px-[10px] rounded-control bg-black/[0.08] text-text-primary text-body font-[500] leading-none transition-colors group-hover:bg-black/[0.12] dark:bg-black/40 dark:group-hover:bg-black/50"
                    >
                      {chip}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center justify-center h-[30px] px-[10px] rounded-control bg-black/[0.05] text-text-tertiary text-body font-[500] leading-none dark:bg-black/25">
                    {t("settings.shortcuts.not_set")}
                  </span>
                )}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </button>

      {/* Floating Conflict Tooltip - Zero layout shift & completely borderless */}
      <AnimatePresence>
        {active && errorText && (
          <motion.div
            ref={tipRef}
            initial={{ opacity: 0, y: 4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            style={{
              left: tipPlacement.left,
              maxWidth: tipPlacement.maxWidth,
            }}
            className={`absolute top-full mt-[6px] z-40 pointer-events-none px-[10px] py-[6px] rounded-control bg-rose-600 shadow-xl flex items-center gap-1.5 text-caption font-[500] text-white select-none border-0 ${tooltipWrapClass}`}
          >
            <span>{errorText}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
