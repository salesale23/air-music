import { useEffect, useState } from "react";
import {
  DialogActions,
  DialogButton,
  DialogHeader,
  useToast,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import { useTranslation } from "@/languages";
import { formatStorageBytes } from "@/shared/utils/cacheManager";
import { useLocalLibraryStore } from "../store/localLibraryStore";

interface RemoveAllLocalDialogProps {
  open: boolean;
  onClose: () => void;
}

// class lists and placeholder shown while the storage usage is being read
const BODY_CLASS = "flex flex-col px-[20px] pb-[20px]";
const HEADER_CLASS = "mb-[20px]";
const PENDING_SIZE = "…";
const TOAST_INFO = "info";
const TOAST_ERROR = "error";
const MAX_WIDTH_PX = 400;

export default function RemoveAllLocalDialog({
  open,
  onClose,
}: RemoveAllLocalDialogProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const localCount = useLocalLibraryStore((state) => state.records.length);
  const clearLocalTracks = useLocalLibraryStore((state) => state.removeAll);
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stillOpen = true;
    setUsageBytes(null);
    void window.airElectron
      ?.localTracksUsage()
      .then((usage) => {
        if (stillOpen) setUsageBytes(usage.bytes);
      })
      .catch(() => undefined);
    return () => {
      stillOpen = false;
    };
  }, [open]);

  const handleConfirm = async () => {
    setIsRemoving(true);
    try {
      await clearLocalTracks();
      toast(t("library.local.removed_all"), TOAST_INFO);
      onClose();
    } catch {
      toast(t("settings.cache.local_cache.error"), TOAST_ERROR);
    } finally {
      setIsRemoving(false);
    }
  };

  const sizeLabel =
    usageBytes === null ? PENDING_SIZE : formatStorageBytes(usageBytes);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) =>
        !nextOpen && !isRemoving ? onClose() : undefined
      }
      maxWidth={MAX_WIDTH_PX}
    >
      <div className={BODY_CLASS}>
        <DialogHeader
          className={HEADER_CLASS}
          title={t("library.local.remove_all_title")}
          description={t("library.local.remove_all_desc", {
            tracks: t("common.tracks", { count: localCount }),
            size: sizeLabel,
          })}
        />
        <DialogActions>
          <DialogButton onClick={onClose} disabled={isRemoving}>
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            variant="danger"
            onClick={() => void handleConfirm()}
            loading={isRemoving}
            disabled={localCount === 0}
          >
            {t("library.local.remove_all")}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}
