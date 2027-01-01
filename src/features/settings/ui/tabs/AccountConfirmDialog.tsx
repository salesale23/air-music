import { useTranslation } from "@/languages";
import {
  DIALOG_BODY_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";

export function AccountConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      maxWidth={400}
      zIndex={260}
    >
      <div className={DIALOG_BODY_CLASS} role="alertdialog">
        <h2 className={DIALOG_TITLE_CLASS}>
          {title}
        </h2>
        <p className={DIALOG_INTRO_CLASS}>
          {description}
        </p>
        <DialogActions className="mt-[20px] !flex-nowrap">
          <DialogButton
            type="button"
            className="!min-w-0 !flex-auto !px-[10px]"
            onClick={onClose}
          >
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="button"
            variant="danger"
            className="!min-w-0 !flex-auto !px-[10px]"
            onClick={onConfirm}
          >
            {confirmLabel}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}
