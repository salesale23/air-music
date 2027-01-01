import { useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "@/languages";
import { showToast } from "@/shared/ui";
import { useLowQualityMode } from "@/shared/lib/lowQuality";
import { isAudioFile, useAudioFileDrop } from "../hooks/useAudioFileDrop";
import { useLocalImport } from "../hooks/useLocalImport";
import LocalDropStack from "./LocalDropStack";

// drop-overlay motion and styling tokens
const EASE = [0.22, 1, 0.36, 1] as const;
const EASE_OUT = "easeOut";
const EASE_IN_OUT = "easeInOut";
const DROP_ZONE_KEY = "local-drop-zone";
const TOAST_ERROR = "error";
const OVERLAY_BASE_CLASS = `pointer-events-none fixed inset-0 z-[9998] flex items-center justify-center`;
const OVERLAY_QUALITY_CLASS = "bg-black/80";
const OVERLAY_FULL_CLASS =
  "bg-black/45 backdrop-blur-2xl backdrop-saturate-150";
const OUTLINE_CLASS =
  "absolute inset-[10px] rounded-[18px] ring-2 ring-white/20";
const CONTENT_CLASS = "flex flex-col items-center gap-[22px] text-center";
const TEXT_GROUP_CLASS = "flex flex-col items-center gap-[6px]";
const TITLE_CLASS = "m-0 text-[22px] font-[600] tracking-[-0.01em] text-white";
const SUBTITLE_CLASS = "m-0 text-[13.5px] text-white/60";
const COUNT_CLASS =
  "rounded-full bg-white/10 px-[12px] py-[5px] text-[12.5px] font-[500] text-white/85";

const TITLE_KEY = "library.local.drop_title";
const SUBTITLE_KEY = "library.local.drop_subtitle";
const COUNT_KEY = "library.local.drop_count";
const UNSUPPORTED_KEY = "library.local.unsupported";

// pulsing ring opacity values in normal quality mode
const RING_PULSE: number[] = [0.55, 1, 0.55];

export default function LocalDropZone() {
  const { t } = useTranslation();
  const reduceEffects = useLowQualityMode();
  const { importFiles } = useLocalImport();

  const handleDrop = useCallback(
    (files: File[]) => {
      const audioFiles = files.filter(isAudioFile);
      if (audioFiles.length === 0) {
        if (files.length > 0) {
          showToast(t(UNSUPPORTED_KEY), TOAST_ERROR);
        }
        return;
      }
      void importFiles(audioFiles);
    },
    [importFiles, t],
  );

  const { dragging, fileCount } = useAudioFileDrop(handleDrop);

  if (!window.airElectron) return null;

  const overlayTone = reduceEffects
    ? OVERLAY_QUALITY_CLASS
    : OVERLAY_FULL_CLASS;

  return (
    <AnimatePresence>
      {dragging && (
        <motion.div
          key={DROP_ZONE_KEY}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className={`${OVERLAY_BASE_CLASS} ${overlayTone}`}
        >
          <motion.div
            initial={{ opacity: 0, scale: 1.015 }}
            animate={{ opacity: reduceEffects ? 1 : RING_PULSE, scale: 1 }}
            transition={{
              opacity: reduceEffects
                ? { duration: 0 }
                : { duration: 1.8, repeat: Infinity, ease: EASE_IN_OUT },
              scale: { duration: 0.3, ease: EASE },
            }}
            className={OUTLINE_CLASS}
          />
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
            className={CONTENT_CLASS}
          >
            <LocalDropStack fileCount={fileCount} />
            <div className={TEXT_GROUP_CLASS}>
              <p className={TITLE_CLASS}>{t(TITLE_KEY)}</p>
              <p className={SUBTITLE_CLASS}>{t(SUBTITLE_KEY)}</p>
            </div>
            {fileCount > 0 && (
              <span className={COUNT_CLASS}>
                {t(COUNT_KEY, { count: fileCount })}
              </span>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
