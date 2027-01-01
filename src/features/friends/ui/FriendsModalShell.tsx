import type { ReactNode as Node } from "react";
import { CloseLine as IconClose } from "@mingcute/react";
import { useTranslation as useTr } from "@/languages";
import Dialog from "@/shared/ui/Dialog";
import {
  FLAT_BACKDROP_CLASS as FLAT_BACKDROP,
  FLAT_PANEL_CLASS as FLAT_PANEL,
} from "@/shared/ui";

interface FriendsModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  count?: number;
  children: Node;
}

const CLOSE_BTN =
  "absolute top-[10px] right-[10px] z-10 inline-flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent p-0 text-text-tertiary transition-colors duration-150 hover:bg-fill hover:text-text-primary";
const HEADER_ROW = "flex items-baseline gap-2.5 pr-9";
const BODY_BOX = "flex min-h-0 flex-col px-[20px] pb-[20px]";
const TITLE_TEXT =
  "m-0 truncate text-[22px] leading-[1.2] font-[700] tracking-[-0.02em] text-text-primary";
const COUNT_TEXT =
  "shrink-0 text-label font-[500] text-text-tertiary tabular-nums";

export function FriendsModalShell({
  open,
  onClose,
  title,
  count,
  children,
}: FriendsModalShellProps) {
  const { t: tr } = useTr();

  // the dialog only reports open/closed; closing is the caller's call to make
  const handleOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      maxWidth={440}
      zIndex={260}
      animateHeight
      backdropClassName={FLAT_BACKDROP}
      className={`pt-[20px] ${FLAT_PANEL}`}
    >
      <div className={BODY_BOX}>
        <div className={HEADER_ROW}>
          <h2 className={TITLE_TEXT}>{title}</h2>
          {count ? <span className={COUNT_TEXT}>{count}</span> : null}
        </div>
        <button
          type="button"
          aria-label={tr("common.close")}
          onClick={onClose}
          className={CLOSE_BTN}
        >
          <IconClose size={17} />
        </button>
        {children}
      </div>
    </Dialog>
  );
}
