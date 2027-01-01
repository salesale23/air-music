import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@/languages";
import {
  DIALOG_BODY_CLASS,
  DIALOG_BUTTON_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import { useRomanizationStore } from "../store/romanizationStore";

const WARN_SECONDS = 3;

/**
 * Single guard for turning romanized lyrics ON (used by both the lyrics
 * screen button and the Settings toggle). Call `requestEnable()`; it shows
 * the "buggy" warning with a 3-second countdown and only enables the
 * setting when the countdown finishes. Cancelling (or closing) leaves the
 * setting off. Turning OFF never goes through here — it is instant.
 *
 * Render one instance somewhere always-mounted (lyrics notch controls and
 * the Settings playback tab each render one and wire their control's
 * on-enable to it) — actually the cleanest wiring is: each control renders
 * this dialog and calls `requestEnable` from its own onClick/onChange.
 */
export function RomanizationWarningDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [secondsLeft, setSecondsLeft] = useState(WARN_SECONDS);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!open) {
      doneRef.current = false;
      setSecondsLeft(WARN_SECONDS);
      return;
    }
    setSecondsLeft(WARN_SECONDS);
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const left = WARN_SECONDS - elapsed;
      if (left <= 0) {
        clearInterval(timer);
        if (!doneRef.current) {
          doneRef.current = true;
          useRomanizationStore.getState().setRomanizedLyricsEnabled(true);
          onClose();
        }
      } else {
        setSecondsLeft(left);
      }
    }, 200);
    return () => clearInterval(timer);
  }, [open, onClose]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      maxWidth={400}
      zIndex={300}
    >
      <div className={DIALOG_BODY_CLASS} role="alertdialog" aria-label={t("lyrics.romanization_buggy_warning_title")}>
        <h2 className={DIALOG_TITLE_CLASS}>
          {t("lyrics.romanization_buggy_warning_title")}
        </h2>
        <p className={DIALOG_INTRO_CLASS}>
          {t("lyrics.romanization_buggy_warning")}
        </p>
        <DialogActions className="mt-[20px] !flex-nowrap">
          <DialogButton
            type="button"
            className={DIALOG_BUTTON_CLASS}
            onClick={onClose}
          >
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="button"
            disabled
            className={DIALOG_BUTTON_CLASS}
            aria-live="polite"
          >
            {t("lyrics.romanization_buggy_enabling_in", { seconds: secondsLeft })}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}