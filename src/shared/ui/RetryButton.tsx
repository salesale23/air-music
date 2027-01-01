import { useTranslation } from "@/languages";
import Button from "./Button";

const RETRY_CLASS = "mt-[10px] !h-[36px] !rounded-[10px] !border-0 px-[16px]";

/**
 * Compact secondary "Try again" button shown inside a failed / offline notice
 * (home feed, playlist page). Only the click handler differs per page.
 */
export function RetryButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button variant="secondary" onClick={onClick} className={RETRY_CLASS}>
      {t("offline.try_again")}
    </Button>
  );
}
