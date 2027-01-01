import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, ApiError } from "@/shared/api";
import type { LyricsReportReason } from "@/shared/contracts/api.generated";
import {
  DialogActions,
  DialogButton,
  DialogHeader,
  TextInput,
  useToast,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { useLyricsStore } from "../store/lyricsStore";

const REPORT_REASONS: LyricsReportReason[] = [
  "wrong_song",
  "wrong_words",
  "out_of_sync",
];

const NOTE_LIMIT = 300;

// class lists and motion presets for the dialog markup
const FORM_CLASS = "flex flex-col px-[20px] pb-[20px]";
const HEADER_CLASS = "mb-[18px]";
const REASON_GROUP_CLASS = "flex flex-wrap gap-[6px]";
const REASON_BASE_CLASS =
  "inline-flex h-[34px] cursor-pointer items-center rounded-[9px] border-none px-[13px] text-label font-[500] leading-none outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-text-primary/40";
const REASON_ON_CLASS = "bg-text-primary text-bg-primary";
const REASON_OFF_CLASS = "bg-fill text-text-primary hover:bg-fill-hover";
const HINT_KEY = "hint";
const HINT_INITIAL = { height: 0, opacity: 0 };
const HINT_ANIMATE = { height: "auto" as const, opacity: 1 };
const HINT_EXIT = { height: 0, opacity: 0 };
const HINT_TRANSITION: {
  duration: number;
  ease: [number, number, number, number];
} = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };
const HINT_WRAPPER_CLASS = "overflow-hidden";
const HINT_TEXT_CLASS =
  "m-0 pt-[10px] text-caption leading-[1.4] text-text-tertiary";
const NOTE_INPUT_CLASS = "mt-[14px]";
const ACTIONS_CLASS = "mt-[18px] !flex-nowrap";

export interface ReportedTrack {
  id: string;
  title: string;
  artist: string;
  durationMs?: number;
}

interface ReportLyricsDialogProps {
  track: ReportedTrack | null;
  open: boolean;
  onClose: () => void;
}

export function ReportLyricsDialog({
  track,
  open,
  onClose,
}: ReportLyricsDialogProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [selectedReasons, setSelectedReasons] = useState<LyricsReportReason[]>(
    [],
  );
  const [noteText, setNoteText] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedReasons([]);
    setNoteText("");
  }, [open, track?.id]);

  const hintReason = selectedReasons[selectedReasons.length - 1];

  const toggleReason = (reason: LyricsReportReason) =>
    setSelectedReasons((current) =>
      current.includes(reason)
        ? current.filter((item) => item !== reason)
        : [...current, reason],
    );

  const submitReport = async () => {
    if (!track || selectedReasons.length === 0) return;
    const { activeProvider, availableProviders, offsetMs } =
      useLyricsStore.getState();
    const shown = availableProviders.find(
      (option) => option.provider === activeProvider,
    );
    setIsSending(true);
    try {
      await api.reportLyrics(track, {
        reasons: selectedReasons,
        note: noteText.trim() || undefined,
        provider: shown?.provider ?? activeProvider ?? undefined,
        syncLevel: shown?.syncLevel,
        offsetMs: offsetMs || undefined,
      });
      toast(t("player.report_lyrics.sent"), "success");
      onClose();
    } catch (err) {
      const rateLimited = err instanceof ApiError && err.status === 429;
      const messageKey = rateLimited
        ? "player.report_lyrics.limit"
        : "player.report_lyrics.error";
      toast(t(messageKey), "error");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next && !isSending ? onClose() : undefined)}
      maxWidth={400}
    >
      <form
        className={FORM_CLASS}
        onSubmit={(event) => {
          event.preventDefault();
          void submitReport();
        }}
      >
        <DialogHeader
          className={HEADER_CLASS}
          title={t("player.report_lyrics.title")}
          description={track ? `${track.title} · ${track.artist}` : undefined}
        />
        <div className={REASON_GROUP_CLASS}>
          {REPORT_REASONS.map((reason) => {
            const checked = selectedReasons.includes(reason);
            return (
              <button
                key={reason}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleReason(reason)}
                className={cn(
                  REASON_BASE_CLASS,
                  checked ? REASON_ON_CLASS : REASON_OFF_CLASS,
                )}
              >
                {t(`player.report_lyrics.${reason}`)}
              </button>
            );
          })}
        </div>
        <AnimatePresence initial={false}>
          {hintReason && (
            <motion.div
              key={HINT_KEY}
              initial={HINT_INITIAL}
              animate={HINT_ANIMATE}
              exit={HINT_EXIT}
              transition={HINT_TRANSITION}
              className={HINT_WRAPPER_CLASS}
            >
              <p key={hintReason} className={HINT_TEXT_CLASS}>
                {t(`player.report_lyrics.${hintReason}_hint`)}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
        <TextInput
          className={NOTE_INPUT_CLASS}
          size="sm"
          value={noteText}
          onChange={(event) => setNoteText(event.target.value)}
          maxLength={NOTE_LIMIT}
          placeholder={t("player.report_lyrics.note")}
          aria-label={t("player.report_lyrics.note")}
        />
        <DialogActions className={ACTIONS_CLASS}>
          <DialogButton
            type="submit"
            variant="primary"
            loading={isSending}
            disabled={selectedReasons.length === 0}
          >
            {t("player.report_lyrics.send")}
          </DialogButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
