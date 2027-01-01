import * as reactApi from "react";
import * as frameMotion from "framer-motion";
import * as mingcute from "@mingcute/react";
import { useTranslation as useTranslator } from "@/languages";
import * as uiKit from "@/shared/ui";
import { cn as composeClass } from "@/shared/lib";
import { useGlideHeight as useHeightGlide } from "@/features/profile/ui/modules/useGlideHeight";
import SwapIcon from "./IconSwap";
import * as stateClasses from "@/shared/ui/stateClasses";

const {
  memo: memoize,
  useEffect: useLifecycle,
  useState: useNumericState,
} = reactApi;
const { AnimatePresence: Presence, motion: motionApi } = frameMotion;
const MotionBox = motionApi.div;
const {
  CheckFill: CheckIcon,
  CloseLine: CloseIcon,
  PlayFill: PlayGlyph,
} = mingcute;
const {
  Dialog: DialogShell,
  DialogActions: ActionsRow,
  DialogButton: ActionButton,
  DialogHeader: HeaderRow,
} = uiKit;
const { INTERACTIVE_TEXT_CLASS: INTERACTIVE_TEXT } = stateClasses;

const TWEEN_EASE = [0.22, 1, 0.36, 1] as const;
const ACCENT_COLOR = "var(--accent-brand-text)";
const SKELETON_BARS = [92, 74, 84, 78, 98];

export type WaveDiscoveryMode = "fresh" | "balanced" | "familiar";

type ArtistRef = {
  id: string | null;
  name: string;
};

export type WaveStyleOption = {
  id: string;
  label: string | null;
  artist: ArtistRef;
  share: number;
};

export type WaveStylesStatus = "failed" | "no_taste" | "ready" | "loading";

type StyleKey = string | null;
type Discovery = WaveDiscoveryMode;
type StyleList = WaveStyleOption[];
type StylesState = WaveStylesStatus;
type ApplyChoice = (styleId: StyleKey, discovery: Discovery) => void;

export type WaveSettingsModalProps = {
  open: boolean;
  onClose: () => void;
  styleId: StyleKey;
  discovery: Discovery;
  styles: StyleList;
  stylesStatus?: StylesState;
  starting?: boolean;
  onApply: ApplyChoice;
};

const TILE_TONES = {
  selected: "bg-accent-brand/35 dark:bg-accent-brand/18 text-text-primary",
  idle: "bg-fill text-text-secondary hover:bg-fill-hover hover:text-text-primary",
} as const;
const CHECK_ON = "mr-[6px] w-[14px] scale-100 opacity-100";
const CHECK_OFF = "mr-0 w-0 scale-50 opacity-0";
const PILL_CLASS =
  "inline-flex max-w-full items-center rounded-full border-0 py-[7px] pl-[14px] pr-[14px] text-label font-[500] transition-[background-color,color,transform] duration-200 ease-out cursor-pointer active:scale-[0.96]";
const CHECK_WRAP_CLASS =
  "flex shrink-0 items-center justify-center overflow-hidden transition-[width,margin,opacity,transform] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)]";
const CHECK_ICON_CLASS = "shrink-0";
const META_CLASS =
  "ml-[6px] shrink-0 text-caption font-[400] text-text-tertiary";
const TITLE_CLASS = "truncate text-text-primary";
const CLOSE_BTN_CLASS =
  "absolute top-[12px] right-[12px] z-10 inline-flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent p-0 text-text-tertiary transition-colors hover:bg-fill hover:text-text-primary disabled:pointer-events-none disabled:opacity-40";
const BODY_CLASS = "flex flex-col gap-[18px] px-[20px] pb-[20px]";
const SECTION_CLASS = "flex flex-col gap-[10px]";
const SECTION_LABEL_CLASS = "text-label font-[500] text-text-primary";
const STAGE_CLASS = "relative overflow-hidden";
const PILL_ROW_CLASS = "flex flex-wrap gap-[8px]";
const SKELETON_CLASS = "h-[34px] animate-pulse rounded-full bg-fill";
const MESSAGE_CLASS = "m-0 text-caption text-text-tertiary";
const RADIO_GROUP_CLASS =
  "relative grid grid-cols-3 gap-[2px] rounded-item bg-fill/60 p-[2px]";
const RADIO_THUMB_CLASS =
  "pointer-events-none absolute top-[2px] bottom-[2px] left-[2px] rounded-[10px] bg-accent-brand/20 dark:bg-accent-brand/12 transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)]";
const RADIO_BTN_CLASS =
  "relative z-10 cursor-pointer rounded-[10px] border-0 bg-transparent px-[10px] py-[6px] text-label font-[400] leading-[1.25] transition-colors duration-150";
const BLOCK_CLASS = "block";
const CAPTION_BLOCK_CLASS = "block text-caption font-[400] text-text-tertiary";
const TONE_ON = "text-text-primary";
const ACTIONS_CLASS = "flex-nowrap pt-[2px]";
const DISABLED_PE = "pointer-events-none";
const HEADER_CLASS = "pr-[28px]";
const DIALOG_CLASS = "pt-[20px]";
const THUMB_WIDTH = "calc((100% - 8px) / 3)";
const BUTTON_TYPE = "button";
const GROUP_ROLE = "group";
const RADIOGROUP_ROLE = "radiogroup";
const RADIO_ROLE = "radio";
const PRIMARY_VARIANT = "primary";
const STYLES_LOADING_KEY = "styles-loading";

const DISCOVERY_CHOICES: {
  value: Discovery;
  labelKey: string;
  captionKey: string;
}[] = [
  {
    value: "familiar",
    labelKey: "home.styleFamiliar",
    captionKey: "home.styleFamiliarCaption",
  },
  {
    value: "balanced",
    labelKey: "home.styleBalanced",
    captionKey: "home.styleBalancedCaption",
  },
  {
    value: "fresh",
    labelKey: "home.styleFresh",
    captionKey: "home.styleFreshCaption",
  },
];

type ChoiceProps = {
  active: boolean;
  showTitle: string;
  subtitle?: string;
  extra?: string;
  onPick: () => void;
};

const StyleChoice = ({ active, showTitle, extra, onPick }: ChoiceProps) => {
  const checkClass = active ? CHECK_ON : CHECK_OFF;
  return (
    <button
      type={BUTTON_TYPE}
      onClick={onPick}
      aria-pressed={active}
      className={composeClass(
        PILL_CLASS,
        active ? TILE_TONES.selected : TILE_TONES.idle,
      )}
    >
      <span
        aria-hidden
        className={composeClass(CHECK_WRAP_CLASS, checkClass)}
        style={{ color: ACCENT_COLOR }}
      >
        <CheckIcon size={14} className={CHECK_ICON_CLASS} />
      </span>
      <span className={TITLE_CLASS}>{showTitle}</span>
      {extra ? <span className={META_CLASS}>{extra}</span> : null}
    </button>
  );
};

const WaveSettingsView = ({
  open: isOpen,
  onClose: dismiss,
  styleId: initialStyleId,
  discovery: initialDiscovery,
  styles: styleOptions,
  stylesStatus: status = "ready",
  starting: isStarting = false,
  onApply: applyChoice,
}: WaveSettingsModalProps) => {
  const { t: tr } = useTranslator();
  const stylesStageRef = useHeightGlide<HTMLDivElement>();

  const [pickedStyle, setPickedStyle] = useNumericState<string | null>(
    initialStyleId,
  );
  const [pickedDiscovery, setPickedDiscovery] =
    useNumericState<Discovery>(initialDiscovery);

  useLifecycle(() => {
    if (!isOpen) return;
    setPickedStyle(initialStyleId);
    setPickedDiscovery(initialDiscovery);
  }, [isOpen, initialStyleId, initialDiscovery]);

  const styleValid =
    pickedStyle === null ||
    styleOptions.some((option) => option.id === pickedStyle);
  useLifecycle(() => {
    if (status === "ready" && !styleValid) setPickedStyle(null);
  }, [status, styleValid]);

  const autoOption = (
    <StyleChoice
      active={pickedStyle === null}
      onPick={() => setPickedStyle(null)}
      showTitle={tr("home.styleAuto")}
    />
  );

  let statusMessage: string | null = null;
  if (status === "no_taste") statusMessage = tr("home.myWaveStylesEmpty");
  else if (status === "failed") statusMessage = tr("home.myWaveStylesFailed");
  else if (status === "ready" && styleOptions.length === 0) {
    statusMessage = tr("home.styleSingleStyle");
  }

  const thumbIndex = Math.max(
    0,
    DISCOVERY_CHOICES.findIndex((o) => o.value === pickedDiscovery),
  );

  return (
    <DialogShell
      open={isOpen}
      onOpenChange={(next) => (!next && !isStarting ? dismiss() : undefined)}
      maxWidth={440}
      className={DIALOG_CLASS}
    >
      <button
        type={BUTTON_TYPE}
        aria-label={tr("common.close")}
        onClick={dismiss}
        disabled={isStarting}
        className={CLOSE_BTN_CLASS}
      >
        <CloseIcon size={17} />
      </button>

      <div className={BODY_CLASS}>
        <HeaderRow
          className={HEADER_CLASS}
          title={tr("home.configureMyWave")}
          description={tr("home.styleHint")}
        />

        <div className={SECTION_CLASS}>
          <span className={SECTION_LABEL_CLASS}>{tr("home.styleLabel")}</span>

          <div ref={stylesStageRef} className={STAGE_CLASS}>
            <Presence mode="popLayout" initial={false}>
              {status === "loading" ? (
                <MotionBox
                  key={STYLES_LOADING_KEY}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: TWEEN_EASE }}
                  className={PILL_ROW_CLASS}
                  role={GROUP_ROLE}
                >
                  {autoOption}
                  {SKELETON_BARS.map((width, index) => (
                    <span
                      key={index}
                      aria-hidden
                      className={SKELETON_CLASS}
                      style={{ width }}
                    />
                  ))}
                </MotionBox>
              ) : (
                <MotionBox
                  key={`styles-${status}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.26, ease: TWEEN_EASE }}
                  className={SECTION_CLASS}
                >
                  <div className={PILL_ROW_CLASS} role={GROUP_ROLE}>
                    {autoOption}
                    {styleOptions.map((option) => (
                      <StyleChoice
                        key={option.id}
                        active={pickedStyle === option.id}
                        onPick={() => setPickedStyle(option.id)}
                        showTitle={option.label || option.artist.name}
                        subtitle={option.label ? option.artist.name : undefined}
                        extra={
                          option.share > 0
                            ? `${Math.max(1, Math.round(option.share * 100))}%`
                            : undefined
                        }
                      />
                    ))}
                  </div>
                  {statusMessage ? (
                    <p className={MESSAGE_CLASS}>{statusMessage}</p>
                  ) : null}
                </MotionBox>
              )}
            </Presence>
          </div>
        </div>

        <div className={SECTION_CLASS}>
          <span className={SECTION_LABEL_CLASS}>
            {tr("home.discoveryLabel")}
          </span>

          <div role={RADIOGROUP_ROLE} className={RADIO_GROUP_CLASS}>
            <span
              aria-hidden
              className={RADIO_THUMB_CLASS}
              style={{
                width: THUMB_WIDTH,
                transform: `translateX(calc(${thumbIndex} * (100% + 2px)))`,
              }}
            />
            {DISCOVERY_CHOICES.map(({ value, labelKey, captionKey }) => {
              const selected = pickedDiscovery === value;
              return (
                <button
                  key={value}
                  type={BUTTON_TYPE}
                  role={RADIO_ROLE}
                  aria-checked={selected}
                  onClick={() => setPickedDiscovery(value)}
                  className={composeClass(
                    RADIO_BTN_CLASS,
                    selected ? TONE_ON : INTERACTIVE_TEXT,
                  )}
                >
                  <span className={BLOCK_CLASS}>{tr(labelKey)}</span>
                  <span className={CAPTION_BLOCK_CLASS}>{tr(captionKey)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <ActionsRow className={ACTIONS_CLASS}>
          <ActionButton onClick={dismiss} disabled={isStarting}>
            {tr("common.cancel")}
          </ActionButton>
          <ActionButton
            variant={PRIMARY_VARIANT}
            aria-busy={isStarting}
            className={isStarting ? DISABLED_PE : undefined}
            onClick={() => {
              if (!isStarting) applyChoice(pickedStyle, pickedDiscovery);
            }}
          >
            <SwapIcon loading={isStarting}>
              <PlayGlyph size={16} />
            </SwapIcon>
            <span>{tr("home.play")}</span>
          </ActionButton>
        </ActionsRow>
      </div>
    </DialogShell>
  );
};

const WaveSettingsModal = memoize(WaveSettingsView);

export default WaveSettingsModal;
