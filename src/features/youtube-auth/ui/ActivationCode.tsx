import * as react from "react";
import * as frameMotion from "framer-motion";
import * as mingcute from "@mingcute/react";
import { useTranslation as translate } from "@/languages";
import { cn as cx } from "@/shared/lib";

const { useEffect, useState } = react;
const { CheckLine: CheckIcon, CopyLine: CopyIcon } = mingcute;

type ActivationCodeModel = {
  code: string | null;
};

export type ActivationCodeProps = ActivationCodeModel;

const RESET_DELAY_MS = 1600;
const FADE_IN = { duration: 0.35, ease: "easeOut" } as const;
const ICON_FLIP = { duration: 0.2, ease: "easeOut" } as const;
const ICON_HIDDEN = { opacity: 0, scale: 0.6 } as const;
const ICON_SHOWN = { opacity: 1, scale: 1 } as const;

const BUTTON_BASE =
  "flex h-[32px] w-full shrink-0 items-center justify-center gap-[6px] rounded-[9px] px-[10px] whitespace-nowrap";
const BUTTON_BG =
  "bg-black/[0.12] hover:bg-black/[0.16] dark:bg-black/45 dark:hover:bg-black/55";
const BUTTON_TEXT =
  "text-[12.5px] font-[700] tracking-[0.01em] text-text-primary transition-colors";
const BUTTON_DISABLED = "disabled:cursor-default";
const TEXT_ROW = "flex items-center gap-[6px]";
const NUMERIC_TEXT = "tabular-nums";
const SWAP_BOX = "relative size-[14px] shrink-0 opacity-70";
const SWAP_LAYER = "absolute inset-0";
const SKELETON_BAR =
  "h-[10px] w-[86px] animate-pulse rounded-full bg-fill-strong";

const ActivationCode = ({ code }: ActivationCodeProps) => {
  const { t: tr } = translate();
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const handle = setTimeout(() => setDone(false), RESET_DELAY_MS);
    return () => clearTimeout(handle);
  }, [done]);

  const copyCode = () => {
    if (!code) return;
    const clipboard = navigator.clipboard;
    void clipboard
      .writeText(code)
      .then(() => setDone(true))
      .catch(() => setDone(false));
  };

  const Mark = done ? CheckIcon : CopyIcon;

  return (
    <button
      type="button"
      onClick={copyCode}
      disabled={!code}
      aria-label={tr("youtube_auth.copy_code")}
      className={cx(BUTTON_BASE, BUTTON_BG, BUTTON_TEXT, BUTTON_DISABLED)}
    >
      {code ? (
        <frameMotion.motion.span
          key={code}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_IN}
          className={TEXT_ROW}
        >
          <span className={NUMERIC_TEXT}>{code}</span>
          <span className={SWAP_BOX}>
            <frameMotion.AnimatePresence initial={false}>
              <frameMotion.motion.span
                key={done ? "copied" : "copy"}
                initial={ICON_HIDDEN}
                animate={ICON_SHOWN}
                exit={ICON_HIDDEN}
                transition={ICON_FLIP}
                className={SWAP_LAYER}
              >
                <Mark size={14} />
              </frameMotion.motion.span>
            </frameMotion.AnimatePresence>
          </span>
        </frameMotion.motion.span>
      ) : (
        <span className={SKELETON_BAR} />
      )}
    </button>
  );
};

export default ActivationCode;
