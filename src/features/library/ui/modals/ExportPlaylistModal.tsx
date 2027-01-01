import { useRef, useState } from "react";
import Dialog from "@/shared/ui/Dialog";
import {
  DIALOG_BODY_16_CLASS,
  DialogActions,
  DialogButton,
  DialogHeader,
  useToast,
} from "@/shared/ui";
import { useTranslation } from "@/languages";
import { useModalStore } from "../../store/modalStore";
import {
  exportPlaylist,
  type ExportKind,
  type ExportProgress,
} from "../../services/export/playlistExport";
import { resolveExportSource } from "../../services/export/resolveSource";
import { cn } from "@/shared/lib";

type Translator =
  ReturnType<typeof useTranslation> extends { t: infer F } ? F : never;
type ShowToast =
  ReturnType<typeof useToast> extends { toast: infer F } ? F : never;
type ExportOutcome = Awaited<ReturnType<typeof exportPlaylist>>;

interface ExportOption {
  id: ExportKind;
  titleKey: string;
  descKey: string;
}

const EXPORT_CHOICES: readonly ExportOption[] = [
  { id: "mp3", titleKey: "export.mp3_title", descKey: "export.mp3_desc" },
  { id: "txt", titleKey: "export.txt_title", descKey: "export.txt_desc" },
  { id: "local", titleKey: "export.local_title", descKey: "export.local_desc" },
];

const CHOICE_BASE_CLASS =
  "flex w-full flex-col gap-[2px] rounded-item border px-[14px] py-[10px] text-left transition-colors cursor-pointer";
const CHOICE_SELECTED_CLASS = "border-accent-primary bg-fill";
const CHOICE_UNSELECTED_CLASS =
  "border-border-alpha-14 bg-transparent hover:bg-fill";
const CHOICE_DISABLED_CLASS = "opacity-60 cursor-default";

function choiceClassName(selected: boolean, disabled: boolean): string {
  return cn(
    CHOICE_BASE_CLASS,
    selected ? CHOICE_SELECTED_CLASS : CHOICE_UNSELECTED_CLASS,
    disabled && CHOICE_DISABLED_CLASS,
  );
}

function progressWidth(progress: ExportProgress): string {
  if (progress.total <= 0) return "0%";
  const ratio = Math.round((progress.done / progress.total) * 100);
  return String(ratio) + "%";
}

function delayedToastCopy(result: ExportOutcome, t: Translator) {
  const where = result.path || result.fileName;
  const skippedNote =
    result.skipped.length > 0
      ? " " + t("export.skipped", { count: result.skipped.length })
      : "";
  return {
    description:
      t("export.done_desc", { count: result.exported, path: where }) +
      skippedNote,
    duration: 8000,
  };
}

function announceOutcome(
  result: ExportOutcome,
  t: Translator,
  toast: ShowToast,
) {
  if (result.noLocal) {
    toast(t("export.no_local"), "info");
    return;
  }
  if (result.cancelled) return;
  if (result.exported === 0 && result.total > 0) {
    toast(t("export.failed"), "error", {
      description: t("export.skipped", { count: result.skipped.length }),
    });
    return;
  }
  toast(t("export.done"), "checkmark", delayedToastCopy(result, t));
}

function ExportProgressMeter({
  progress,
  t,
}: {
  progress: ExportProgress;
  t: Translator;
}) {
  return (
    <div className="flex flex-col gap-[6px]">
      <span className="text-caption text-text-secondary">
        {t("export.progress", {
          done: progress.done,
          total: progress.total,
        })}
      </span>
      <div className="h-[6px] w-full overflow-hidden rounded-full bg-border-alpha-14">
        <div
          className="h-full bg-accent-primary transition-[width] duration-200"
          style={{ width: progressWidth(progress) }}
        />
      </div>
    </div>
  );
}

export default function ExportPlaylistModal() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const open = useModalStore((s) => s.exportOpen);
  const detail = useModalStore((s) => s.exportDetail);
  const close = useModalStore((s) => s.closeExport);
  const [kind, setKind] = useState<ExportKind>("mp3");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  async function handleExport() {
    if (!detail || busy) return;
    setError("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const source = await resolveExportSource(detail);
      setProgress({ done: 0, total: source.tracks.length });
      const outcome = await exportPlaylist(source, kind, {
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      announceOutcome(outcome, t, toast);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : t("export.failed");
      setError(msg);
      toast(t("export.failed"), "error", { description: msg });
    } finally {
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && !busy) close();
  }

  function handleCancel() {
    abortRef.current?.abort();
    close();
  }

  const description = detail
    ? t("export.description", { title: detail.title })
    : undefined;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} maxWidth={440}>
      <div className={DIALOG_BODY_16_CLASS}>
        <DialogHeader title={t("export.title")} description={description} />
        <div
          className="flex flex-col gap-[8px]"
          role="radiogroup"
          aria-label={t("export.title")}
        >
          {EXPORT_CHOICES.map((choice) => {
            const selected = kind === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={busy}
                onClick={() => setKind(choice.id)}
                className={choiceClassName(selected, busy)}
              >
                <span className="text-label font-[500] text-text-primary">
                  {t(choice.titleKey)}
                </span>
                <span className="text-caption text-text-tertiary">
                  {t(choice.descKey)}
                </span>
              </button>
            );
          })}
        </div>
        {busy && progress ? (
          <ExportProgressMeter progress={progress} t={t} />
        ) : null}
        {error ? (
          <span className="text-caption text-accent-primary">{error}</span>
        ) : null}
        <DialogActions>
          <DialogButton type="button" onClick={handleCancel} disabled={false}>
            {busy ? t("export.cancel") : t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="button"
            variant="primary"
            onClick={() => void handleExport()}
            loading={busy}
            disabled={busy}
          >
            {t("export.action")}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}
