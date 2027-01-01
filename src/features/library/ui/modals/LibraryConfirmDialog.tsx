import type { ReactNode } from "react";
import {
  DialogActions,
  DialogButton,
  DialogHeader,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import { useTranslation } from "@/languages";

interface LibraryConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** Preview of the item the action applies to. */
  children?: ReactNode;
  pending: boolean;
  confirmVariant?: "primary" | "danger";
  /** Confirm button text while the action is pending. */
  pendingLabel: string;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  onConfirm: () => void;
}

/**
 * The 380px confirm dialog used by the library modals: a header, an item
 * preview and a cancel/confirm action pair.
 */
export default function LibraryConfirmDialog({
  open,
  onClose,
  title,
  description,
  children,
  pending,
  confirmVariant = "primary",
  pendingLabel,
  confirmLabel,
  confirmDisabled,
  onConfirm,
}: LibraryConfirmDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next ? onClose() : undefined)}
      maxWidth={380}
    >
      <div className="flex flex-col px-[20px] pb-[20px]">
        <DialogHeader
          className="mb-[16px]"
          title={title}
          description={description}
        />

        {children}

        <DialogActions>
          <DialogButton onClick={onClose} disabled={pending}>
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            variant={confirmVariant}
            onClick={onConfirm}
            loading={pending}
            disabled={confirmDisabled}
          >
            {pending ? pendingLabel : (confirmLabel ?? t("common.confirm"))}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}
