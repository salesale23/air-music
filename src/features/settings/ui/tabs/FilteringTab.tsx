import { useTranslation } from "@/languages";
import { ToggleSwitch } from "@/shared/ui";
import { SettingRow, SettingSection } from "../controls";
import {
  BUILT_IN_AI_ARTISTS,
  usePersonalizationStore,
} from "@/features/personalization";
import { playerEngine } from "@/features/player/engine/playerEngine";

const ROW_CLASS =
  "px-gutter-md flex min-h-[56px] items-center justify-between gap-gutter-md border-t border-rd-outline-variant py-[10px] first:border-t-0";
const TITLE_CLASS =
  "min-w-0 break-words text-pretty font-rd-display text-rd-title-sm text-rd-on-surface";
const SUB_CLASS =
  "min-w-0 break-words text-pretty font-rd-display text-rd-body-sm text-rd-on-surface-variant";
const ACTION_CLASS =
  "shrink-0 rounded-full border border-rd-outline-variant px-[12px] py-[6px] font-rd-display text-rd-label-md text-rd-on-surface transition-colors hover:bg-rd-surface-container-high";
const CHIP_CLASS =
  "rounded-full bg-rd-surface-container-high px-[10px] py-[4px] font-rd-display text-rd-label-sm text-rd-on-surface-variant";
const EMPTY_CLASS =
  "px-gutter-md py-[14px] text-pretty font-rd-display text-rd-body-md text-rd-on-surface-variant";

export function FilteringTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  const setAiDetection = usePersonalizationStore((state) => state.setAiDetection);
  const aiResults = usePersonalizationStore((state) => state.aiResults);
  const aiOverrides = usePersonalizationStore((state) => state.aiOverrides);
  const aiUploaders = usePersonalizationStore((state) => state.aiUploaders);
  const markWrongDetection = usePersonalizationStore((state) => state.markWrongDetection);
  const unflagAiUploader = usePersonalizationStore((state) => state.unflagAiUploader);
  const notInterested = usePersonalizationStore((state) => state.notInterested);
  const removeNotInterested = usePersonalizationStore((state) => state.removeNotInterested);

  const searching = Boolean(searchQuery?.trim());

  // Songs marked as AI by hand first, then detected ones (newest first).
  // "Wrong detection" undoes either one for that song.
  const hiddenAi = [
    ...Object.entries(aiOverrides)
      .filter(([, value]) => value === "ai")
      .map(([id]) => ({ id, reason: "manual" })),
    ...Object.entries(aiResults)
      .filter(([id, result]) => result.ai && aiOverrides[id] !== "human")
      .sort((a, b) => b[1].at - a[1].at)
      .map(([id, result]) => ({ id, reason: String(result.reason) })),
  ];

  const reasonLabel = (reason: string) => {
    const key = `settings.filtering.reason.${reason}`;
    const translated = t(key);
    return translated === key ? reason : translated;
  };

  const onToggleAi = (next: boolean) => {
    setAiDetection(next);
    if (next) playerEngine.applyAiDetectionChange();
  };

  return (
    <div className="flex flex-col gap-[28px]">
      <SettingSection label={t("settings.filtering.section_detection")}>
        <SettingRow
          title={t("settings.ai_detection.title")}
          description={t("settings.ai_detection.description")}
          titleKey="settings.ai_detection.title"
          descKey="settings.ai_detection.description"
          searchQuery={searchQuery}
          control={
            <ToggleSwitch variant="rd" checked={aiDetection} onChange={onToggleAi} />
          }
        />
      </SettingSection>

      {!searching && (
        <>
          <SettingSection label={t("settings.filtering.hidden_ai.title")}>
            {hiddenAi.length === 0 ? (
              <div className={EMPTY_CLASS}>{t("settings.filtering.hidden_ai.empty")}</div>
            ) : (
              hiddenAi.map(({ id, reason }) => (
                <div key={id} className={ROW_CLASS}>
                  <div className="flex min-w-0 flex-col gap-[2px]">
                    <span className={TITLE_CLASS}>{id}</span>
                    <span className={SUB_CLASS}>{reasonLabel(reason)}</span>
                  </div>
                  <button
                    type="button"
                    className={ACTION_CLASS}
                    onClick={() => markWrongDetection(id)}
                  >
                    {t("settings.filtering.hidden_ai.wrong")}
                  </button>
                </div>
              ))
            )}
          </SettingSection>

          {aiUploaders.length > 0 && (
            <SettingSection label={t("settings.filtering.ai_uploaders.marked_title")}>
              {aiUploaders.map((entry) => (
                <div key={entry.id} className={ROW_CLASS}>
                  <div className="flex min-w-0 flex-col gap-[2px]">
                    <span className={TITLE_CLASS}>{entry.name || entry.id}</span>
                    <span className={SUB_CLASS}>{entry.id}</span>
                  </div>
                  <button
                    type="button"
                    className={ACTION_CLASS}
                    onClick={() => unflagAiUploader(entry.id)}
                  >
                    {t("settings.filtering.not_interested.remove")}
                  </button>
                </div>
              ))}
            </SettingSection>
          )}

          <SettingSection label={t("settings.filtering.not_interested.title")}>
            {notInterested.length === 0 ? (
              <div className={EMPTY_CLASS}>
                {t("settings.filtering.not_interested.empty")}
              </div>
            ) : (
              notInterested.map((entry) => (
                <div key={entry.id} className={ROW_CLASS}>
                  <div className="flex min-w-0 flex-col gap-[2px]">
                    <span className={TITLE_CLASS}>{entry.title || entry.id}</span>
                    {entry.artist ? <span className={SUB_CLASS}>{entry.artist}</span> : null}
                  </div>
                  <button
                    type="button"
                    className={ACTION_CLASS}
                    onClick={() => removeNotInterested(entry.id)}
                  >
                    {t("settings.filtering.not_interested.remove")}
                  </button>
                </div>
              ))
            )}
          </SettingSection>

          <SettingSection label={t("settings.filtering.ai_artists.title")}>
            <div className="flex flex-col gap-[10px] px-gutter-md py-[14px]">
              <span className={SUB_CLASS}>
                {t("settings.filtering.ai_artists.description")}
              </span>
              <div className="flex flex-wrap gap-[6px]">
                {BUILT_IN_AI_ARTISTS.map((name) => (
                  <span key={name} className={CHIP_CLASS}>
                    {name}
                  </span>
                ))}
              </div>
            </div>
          </SettingSection>
        </>
      )}
    </div>
  );
}
