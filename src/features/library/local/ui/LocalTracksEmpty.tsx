import { FileMusicLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { HERO_BUTTON_CLASS } from "@/shared/ui";
import Button from "@/shared/ui/Button";
import TrackListEmptyState from "../../ui/TrackListEmptyState";

interface LocalTracksEmptyProps {
  importing: boolean;
  onAddFiles: () => void;
}

export default function LocalTracksEmpty({
  importing,
  onAddFiles,
}: LocalTracksEmptyProps) {
  const { t } = useTranslation();
  return (
    <TrackListEmptyState
      icon={<FileMusicLine size={40} className="text-border-alpha-33" />}
      title={t("library.local.empty_title")}
      subtitle={t("library.local.empty_subtitle")}
      action={
        <Button
          variant="primary"
          onClick={onAddFiles}
          disabled={importing}
          className={`${HERO_BUTTON_CLASS} px-[22px]`}
        >
          {importing
            ? t("library.local.importing")
            : t("library.local.add_files")}
        </Button>
      }
    />
  );
}
