import { ConfirmPill } from "@/shared/ui";
import { formatStorageBytes } from "@/shared/utils/cacheManager";
import { useTweenedNumber } from "./StorageOverview";

/** size label that counts up or down to the new byte total, with a confirm step before removing */
export function StorageSizeAction({
  bytes,
  actionLabel,
  confirmLabel,
  onConfirm,
  disabled = false,
}: {
  bytes: number;
  actionLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const animatedBytes = useTweenedNumber(bytes);
  const label = formatStorageBytes(Math.round(animatedBytes));

  return (
    <ConfirmPill
      label={label}
      actionLabel={actionLabel}
      confirmLabel={confirmLabel}
      onConfirm={onConfirm}
      disabled={disabled}
    />
  );
}
