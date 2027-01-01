import { useTranslation } from "@/languages";

/**
 * The second line of a shared-queue row: the artists, then who added the song.
 * Used in place of the plain artists line so "Added by ..." shows in the row itself.
 */
export default function SharedAirAddedBy({
  artists,
  addedBy,
}: {
  artists: string;
  addedBy: string;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex min-w-0 items-center gap-[6px]">
      {artists ? <span className="truncate">{artists}</span> : null}
      <span className="shrink-0 text-text-tertiary">
        {t("shared_air.added_by", { name: addedBy })}
      </span>
    </span>
  );
}
