import {
  memo as memoize,
  useLayoutEffect as useLayoutSync,
  useRef as useElementRef,
  useState as useNumericState,
  type KeyboardEvent as KeyEvent,
  type WheelEvent as WheelEvt,
} from "react";
import * as frameMotion from "framer-motion";
import * as mingcuteIcons from "@mingcute/react";
import { useTranslation as useTranslator } from "@/languages";
import { cn as composeClass } from "@/shared/lib";
import * as uiKit from "@/shared/ui";
import * as playerStoreModule from "../store/playerStore";
import * as engineModule from "../engine/playerEngine";
import * as eqModule from "../engine/equalizer";

const MotionView = frameMotion.motion.div;
const {
  AddLine: AddIcon,
  CheckLine: CheckIcon,
  CloseLine: CloseIcon,
} = mingcuteIcons;
const {
  SLIDING_PILL_SOFT_SPRING: PILL_SPRING,
  SlidingPill: Pill,
  ToggleSwitch: RdSwitch,
} = uiKit;
const { usePlayerStore: usePlayerState } = playerStoreModule;
const { playerEngine: engine } = engineModule;
const {
  EQ_BANDS: BANDS,
  EQ_MAX_CUSTOM_PRESETS: MAX_CUSTOM,
  EQ_MAX_DB: MAX_DB,
  EQ_MIN_DB: MIN_DB,
  EQ_PRESETS: PRESETS,
  EQ_PRESET_CATEGORIES: CATEGORIES,
  EQ_PRESET_NAME_MAX: NAME_MAX,
  FLAT_EQ: FLAT,
  clampEqGain: clampGain,
  findEqCustomPreset: findCustomPreset,
  findEqPreset: findPreset,
  formatEqFrequency: formatFrequency,
} = eqModule;
type EqPresetCategory = eqModule.EqPresetCategory;

export type EqualizerPickerProps = {
  className?: string;
};

type EqTabKey = EqPresetCategory | "custom";
const TABS: EqTabKey[] = [...CATEGORIES, "custom"];

const fmtDb = (db: number) => {
  const sign = db > 0 ? "+" : "";
  const shown = Number.isInteger(db) ? db : db.toFixed(1);
  return `${sign}${shown}`;
};

const ratioOf = (db: number) => (db - MIN_DB) / (MAX_DB - MIN_DB);

const PRESET_PILL_ID = "active-eq-preset";
const TAB_PILL_ID = "active-eq-tab";
const GLIDE_IDLE = "0s";
const GLIDE_ACTIVE = "0.32s cubic-bezier(0.22, 1, 0.36, 1)";
const ARROW_UP = "ArrowUp";
const ARROW_DOWN = "ArrowDown";
const BUTTON_TYPE = "button";
const SUBMIT_TYPE = "submit";
const SLIDER_ROLE = "slider";
const ORIENTATION_VERTICAL = "vertical";
const AUTO_HEIGHT = "auto";

// Layout is the redesign (rd) equalizer popover: an eyebrow + headline header
// with the master switch, a four-up tab strip, a wrapped preset chip grid,
// the ten-band rail row and a per-track footer.
const ROOT_CLASS =
  "flex select-none flex-col gap-gutter-md font-rd-display text-rd-on-surface";

const HEADER_CLASS =
  "flex items-start justify-between gap-gutter-md";
const HEADER_TEXT_CLASS = "min-w-0";
const EYEBROW_CLASS =
  "mb-gutter-xs flex items-center gap-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-accent";
const EYEBROW_DOT_CLASS = "h-[6px] w-[6px] shrink-0 rounded-full bg-rd-accent";
const TITLE_CLASS = "m-0 font-rd-display text-rd-headline-md text-rd-on-surface";
const HEADER_HINT_CLASS =
  "m-0 mt-[2px] font-rd-display text-rd-body-md text-rd-on-surface-variant";
const MASTER_TOGGLE_WRAP = "shrink-0 pt-[2px]";

const CHIP_BG_ACTIVE = "rounded-rd-sm bg-rd-primary";
const TAB_BG_ACTIVE = "rounded-rd-sm bg-rd-surface-highest";
const TRACK_BASE_CLASS =
  "absolute inset-y-0 left-1/2 w-[6px] -translate-x-1/2 rounded-full bg-rd-surface-highest";
const RANGE_FILL_CLASS =
  "absolute left-1/2 w-[6px] -translate-x-1/2 rounded-full bg-rd-accent";
const THUMB_CLASS =
  "absolute left-1/2 h-[14px] w-[14px] -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-rd-accent bg-rd-surface-lowest shadow-sm group-hover:scale-110 group-focus-visible:scale-110";
const VALUE_LABEL_CLASS =
  "h-[16px] font-rd-mono text-[12px] leading-[16px] font-[400] tabular-nums transition-colors";
const SLIDER_BOX_CLASS =
  "group relative h-[104px] w-[22px] cursor-ns-resize touch-none rounded-rd-sm outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-rd-accent";
const DIM_OPACITY = "opacity-40";
const CHIP_DELETE_CLASS =
  "absolute -right-[7px] -top-[7px] flex h-[18px] w-[18px] items-center justify-center rounded-full border-0 bg-rd-primary text-rd-on-primary opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100";
const CHIP_WRAP_CLASS = "group relative min-w-0";
const FREQ_LABEL_CLASS =
  "font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";
const TONE_ON = "text-rd-on-surface";
const TONE_OFF = "text-rd-on-surface-variant";
const TAB_OFF_TONE =
  "text-rd-on-surface-variant hover:text-rd-on-surface";
const SLIDER_STACK_CLASS = "flex flex-col items-center gap-[4px]";
const TAB_STRIP_CLASS =
  "grid grid-cols-4 gap-gutter-xs rounded-rd-md border border-rd-outline-variant bg-rd-surface-low p-gutter-xs";
const TAB_BTN_CLASS =
  "relative min-w-0 rounded-rd-sm border-0 px-gutter-xs py-[5px] font-rd-display text-[12px] leading-[16px] font-[500] tracking-[0.25px] transition-colors";
const COLUMN_CLASS = "flex flex-col gap-gutter-md";
const PRESET_GRID_CLASS = "grid grid-cols-4 gap-gutter-xs";
const CUSTOM_COLUMN_CLASS = "flex flex-col gap-gutter-sm";
const NAME_FORM_CLASS = "flex gap-gutter-xs";
const NAME_INPUT_CLASS =
  "h-[32px] min-w-0 flex-1 rounded-rd-sm border border-rd-outline-variant bg-rd-surface-low px-gutter-sm font-rd-display text-rd-body-md text-rd-on-surface outline-none placeholder:text-rd-on-surface-variant focus:border-rd-accent";
const SAVE_BTN_CLASS =
  "flex h-[32px] w-[36px] shrink-0 items-center justify-center rounded-rd-sm border-0 bg-rd-primary text-rd-on-primary transition-opacity outline-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-rd-accent";
const CHIP_CLASS =
  "relative flex min-h-[34px] min-w-0 items-center justify-center rounded-rd-sm border-0 px-gutter-sm py-[7px] text-center font-rd-display text-[12px] leading-[16px] font-[500] tracking-[0.25px] transition-colors";
const CHIP_IDLE_CLASS =
  "bg-rd-surface-high text-rd-on-surface-variant hover:text-rd-on-surface";
const CHIP_ACTIVE_TONE = "bg-rd-primary text-rd-on-primary";
const ADD_CHIP_CLASS =
  "relative flex h-[32px] w-full cursor-pointer items-center justify-center gap-gutter-xs rounded-rd-sm border border-dashed border-rd-outline-variant bg-transparent px-gutter-sm font-rd-display text-rd-label-sm text-rd-on-surface-variant transition-colors hover:border-rd-accent hover:text-rd-on-surface disabled:cursor-default disabled:opacity-40";
const HINT_CLASS =
  "font-rd-display text-rd-label-sm text-rd-on-surface-variant";
const MOTION_WRAP_CLASS = "-m-[8px] overflow-hidden";
const LIST_PAD_CLASS = "p-[8px]";
const BAND_GRID_CLASS = "grid grid-cols-10 items-end gap-gutter-xs";
const FOOTER_CLASS =
  "flex items-center justify-between gap-gutter-md border-t border-rd-outline-variant pt-gutter-md";
const FOOTER_TEXT_CLASS = "min-w-0";
const FOOTER_TITLE_CLASS =
  "m-0 font-rd-display text-rd-title-md text-rd-on-surface";
const FOOTER_HINT_CLASS =
  "m-0 mt-[2px] font-rd-display text-rd-body-md text-rd-on-surface-variant";
const RELATIVE_BLOCK = "relative block truncate";
const RELATIVE_WRAP = "relative break-words";
const FULL_WIDTH = "w-full";

/** Spring pill behind the currently applied preset chip. */
const ActivePill = () => {
  return (
    <Pill
      layoutId={PRESET_PILL_ID}
      className={CHIP_BG_ACTIVE}
      transition={PILL_SPRING}
    />
  );
};

type BandProps = {
  frequency: number;
  value: number;
  dimmed: boolean;
  onGain: (db: number) => void;
};

const EqBandSlider = ({ frequency, value, dimmed, onGain }: BandProps) => {
  const trackRef = useElementRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useNumericState(false);
  const motionSpec = dragging ? GLIDE_IDLE : GLIDE_ACTIVE;
  const label = `${formatFrequency(frequency)} Hz`;

  const applyAt = (clientY: number) => {
    const box = trackRef.current?.getBoundingClientRect();
    if (!box || box.height <= 0) return;
    const pos = 1 - (clientY - box.top) / box.height;
    const db = clampGain(MIN_DB + pos * (MAX_DB - MIN_DB));
    if (db !== value) onGain(db);
  };

  const stopDrag = () => setDragging(false);

  const onKey = (kev: KeyEvent<HTMLDivElement>) => {
    const delta =
      kev.key === ARROW_UP ? 0.5 : kev.key === ARROW_DOWN ? -0.5 : 0;
    if (!delta) return;
    kev.preventDefault();
    onGain(clampGain(value + delta));
  };

  const onWheel = (wev: WheelEvt<HTMLDivElement>) => {
    wev.stopPropagation();
    onGain(clampGain(value + (wev.deltaY < 0 ? 0.5 : -0.5)));
  };

  const ratio = ratioOf(value);
  const zero = ratioOf(0);
  const filled = Math.abs(ratio - zero);
  const bottom = Math.min(ratio, zero);

  const valueTone = Math.abs(value) > 0.01 ? TONE_ON : TONE_OFF;

  return (
    <div className={SLIDER_STACK_CLASS}>
      <span className={composeClass(VALUE_LABEL_CLASS, valueTone)}>
        {fmtDb(value)}
      </span>
      <div
        ref={trackRef}
        role={SLIDER_ROLE}
        tabIndex={0}
        aria-label={label}
        aria-orientation={ORIENTATION_VERTICAL}
        aria-valuemin={MIN_DB}
        aria-valuemax={MAX_DB}
        aria-valuenow={value}
        aria-valuetext={`${fmtDb(value)} dB`}
        className={composeClass(SLIDER_BOX_CLASS, dimmed && DIM_OPACITY)}
        onPointerDown={(ev) => {
          ev.stopPropagation();
          ev.currentTarget.setPointerCapture(ev.pointerId);
          setDragging(true);
          applyAt(ev.clientY);
        }}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onLostPointerCapture={stopDrag}
        onPointerMove={(mev) => {
          if (mev.currentTarget.hasPointerCapture(mev.pointerId)) {
            applyAt(mev.clientY);
          }
        }}
        onDoubleClick={() => onGain(0)}
        onWheel={onWheel}
        onKeyDown={onKey}
      >
        <div className={TRACK_BASE_CLASS} />
        <div
          className={RANGE_FILL_CLASS}
          style={{
            bottom: `${bottom * 100}%`,
            height: `${filled * 100}%`,
            transition: `bottom ${motionSpec}, height ${motionSpec}`,
          }}
        />
        <div
          className={THUMB_CLASS}
          style={{
            bottom: `${ratio * 100}%`,
            transition: `bottom ${motionSpec}, transform 0.15s`,
          }}
        />
      </div>
      <span className={FREQ_LABEL_CLASS}>{formatFrequency(frequency)}</span>
    </div>
  );
};

type ChipProps = {
  name: string;
  active: boolean;
  onApply: () => void;
  onDelete: () => void;
};

const CustomChip = ({ name, active, onApply, onDelete }: ChipProps) => {
  const { t: tr } = useTranslator();
  const removeLabel = tr("player.eq_delete_preset");
  return (
    <div className={CHIP_WRAP_CLASS}>
      <button
        type={BUTTON_TYPE}
        onClick={onApply}
        className={composeClass(
          CHIP_CLASS,
          FULL_WIDTH,
          active ? CHIP_ACTIVE_TONE : CHIP_IDLE_CLASS,
        )}
      >
        {active && <ActivePill />}
        <span className={RELATIVE_WRAP}>{name}</span>
      </button>
      <button
        type={BUTTON_TYPE}
        aria-label={removeLabel}
        title={removeLabel}
        onClick={onDelete}
        className={CHIP_DELETE_CLASS}
      >
        <CloseIcon size={10} />
      </button>
    </div>
  );
};

const EqPickerImpl = ({ className: extraClass }: EqualizerPickerProps) => {
  const { t: tr } = useTranslator();
  // subscribe to individual fields instead of usePlayerState, which
  // re-rendered the picker on every playback position tick
  const isEqEnabled = usePlayerState((state) => state.isEqEnabled) ?? false;
  const eqGains = usePlayerState((state) => state.eqGains) ?? FLAT;
  const customPresets = usePlayerState((state) => state.eqCustomPresets);
  const trackId = usePlayerState((state) => state.currentTrack?.id);
  const savedForTrack = usePlayerState((state) =>
    Boolean(trackId && state.trackAudioOverrides?.[trackId]?.eq),
  );
  const activePreset = findPreset(eqGains);
  const customMatch = activePreset
    ? null
    : findCustomPreset(customPresets, eqGains);

  const initialTab = (): EqTabKey =>
    customMatch ? "custom" : (activePreset?.category ?? "enhance");
  const [tab, setTab] = useNumericState<EqTabKey>(initialTab);
  const [naming, setNaming] = useNumericState(false);
  const [nameDraft, setDraftName] = useNumericState("");

  // touching a band or preset means "I want the EQ", so switch it on
  const applyBands = (nextLevels: number[]) => {
    engine.setEqGains(nextLevels);
    if (!isEqEnabled) engine.setIsEqEnabled(true);
  };

  const setBandAt = (index: number, db: number) => {
    const gains = [...eqGains];
    gains[index] = db;
    applyBands(gains);
  };

  const commitName = () => {
    if (nameDraft.trim()) engine.saveEqPreset(nameDraft);
    setDraftName("");
    setNaming(false);
  };

  const canAddPreset = customPresets.length < MAX_CUSTOM;
  const hasCustom = customPresets.length > 0;
  const hasNoCustom = !hasCustom && !naming;

  const listRef = useElementRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useNumericState<number | null>(null);
  useLayoutSync(() => {
    const node = listRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setListHeight(node.offsetHeight));
    observer.observe(node);
    const stopObserving = () => observer.disconnect();
    return stopObserving;
  }, []);

  const presets =
    tab === "custom" ? [] : PRESETS.filter((preset) => preset.category === tab);

  return (
    <div
      className={composeClass(ROOT_CLASS, extraClass)}
      onClick={(ev) => ev.stopPropagation()}
    >
      <div className={HEADER_CLASS}>
        <div className={HEADER_TEXT_CLASS}>
          <div className={EYEBROW_CLASS}>
            <span className={EYEBROW_DOT_CLASS} aria-hidden />
            {tr("player.eq_eyebrow")}
          </div>
          <h2 className={TITLE_CLASS}>{tr("player.equalizer")}</h2>
          <p className={HEADER_HINT_CLASS}>{tr("player.equalizer_hint")}</p>
        </div>
        <div className={MASTER_TOGGLE_WRAP}>
          <RdSwitch
            checked={isEqEnabled}
            ariaLabel={tr("player.equalizer")}
            onChange={(enabled) => engine.setIsEqEnabled(enabled)}
            variant="rd"
          />
        </div>
      </div>

      <div className={COLUMN_CLASS}>
        <div className={TAB_STRIP_CLASS}>
          {TABS.map((id) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                type={BUTTON_TYPE}
                onClick={() => setTab(id)}
                className={composeClass(
                  TAB_BTN_CLASS,
                  isActive ? TONE_ON : TAB_OFF_TONE,
                )}
              >
                {isActive && (
                  <Pill
                    layoutId={TAB_PILL_ID}
                    className={TAB_BG_ACTIVE}
                    transition={PILL_SPRING}
                  />
                )}
                <span className={RELATIVE_BLOCK}>
                  {tr(`player.eq_tab_${id}`)}
                </span>
              </button>
            );
          })}
        </div>

        <MotionView
          className={MOTION_WRAP_CLASS}
          initial={false}
          animate={{ height: listHeight ?? AUTO_HEIGHT }}
          transition={{ ease: [0.22, 1, 0.36, 1], duration: 0.26 }}
        >
          <div ref={listRef} className={LIST_PAD_CLASS}>
            {tab !== "custom" ? (
              <div className={PRESET_GRID_CLASS}>
                {presets.map((preset) => {
                  const active = isEqEnabled && activePreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type={BUTTON_TYPE}
                      onClick={() => applyBands(preset.gains)}
                      className={composeClass(
                        CHIP_CLASS,
                        FULL_WIDTH,
                        active ? CHIP_ACTIVE_TONE : CHIP_IDLE_CLASS,
                      )}
                    >
                      {active && <ActivePill />}
                      <span className={RELATIVE_WRAP}>
                        {tr(`player.eq_preset_${preset.id}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={CUSTOM_COLUMN_CLASS}>
                {hasCustom && (
                  <div className={PRESET_GRID_CLASS}>
                    {customPresets.map((preset) => (
                      <CustomChip
                        key={preset.id}
                        name={preset.name}
                        active={isEqEnabled && customMatch?.id === preset.id}
                        onApply={() => applyBands(preset.gains)}
                        onDelete={() => engine.deleteEqPreset(preset.id)}
                      />
                    ))}
                  </div>
                )}

                {naming ? (
                  <form
                    className={NAME_FORM_CLASS}
                    onSubmit={(sev) => {
                      sev.preventDefault();
                      commitName();
                    }}
                  >
                    <input
                      autoFocus
                      value={nameDraft}
                      maxLength={NAME_MAX}
                      placeholder={tr("player.eq_preset_name")}
                      onChange={(cev) => setDraftName(cev.target.value)}
                      onBlur={() => {
                        if (!nameDraft.trim()) setNaming(false);
                      }}
                      className={NAME_INPUT_CLASS}
                    />
                    <button
                      type={SUBMIT_TYPE}
                      aria-label={tr("player.eq_save_preset")}
                      disabled={!nameDraft.trim()}
                      className={SAVE_BTN_CLASS}
                    >
                      <CheckIcon size={14} />
                    </button>
                  </form>
                ) : (
                  <button
                    type={BUTTON_TYPE}
                    disabled={!canAddPreset}
                    onClick={() => setNaming(true)}
                    className={ADD_CHIP_CLASS}
                  >
                    <AddIcon size={12} />
                    {canAddPreset
                      ? tr("player.eq_save_preset")
                      : tr("player.eq_presets_full")}
                  </button>
                )}

                {hasNoCustom && (
                  <span className={HINT_CLASS}>
                    {tr("player.eq_custom_empty")}
                  </span>
                )}
              </div>
            )}
          </div>
        </MotionView>
      </div>

      <div className={BAND_GRID_CLASS}>
        {BANDS.map((frequency, index) => (
          <EqBandSlider
            key={frequency}
            frequency={frequency}
            value={eqGains[index] ?? 0}
            dimmed={!isEqEnabled}
            onGain={(db) => setBandAt(index, db)}
          />
        ))}
      </div>

      <div className={FOOTER_CLASS}>
        <div className={FOOTER_TEXT_CLASS}>
          <p className={FOOTER_TITLE_CLASS}>{tr("player.save_for_this_song")}</p>
          <p className={FOOTER_HINT_CLASS}>
            {trackId
              ? tr("player.save_eq_for_song_hint")
              : tr("player.save_for_song_no_track")}
          </p>
        </div>
        <RdSwitch
          checked={savedForTrack}
          ariaLabel={tr("player.save_for_this_song")}
          disabled={!trackId}
          onChange={(saved) => engine.setTrackEqSaved(saved)}
          variant="rd"
        />
      </div>
    </div>
  );
};

const EqPicker = memoize(EqPickerImpl);

export { EqPicker as EqualizerPicker };
export default EqPicker;
