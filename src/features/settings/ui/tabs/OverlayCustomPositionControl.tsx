import { useState } from "react";
import { useTranslation } from "@/languages";
import { TextInput } from "@/shared/ui";

export interface OverlayCustomPositionControlProps {
  value: { x: number; y: number } | null;
  onApply: (pos: { x: number; y: number } | null) => void;
  disabled?: boolean;
}

type Axis = "x" | "y";
const AXES: readonly Axis[] = ["x", "y"];
const KEY_PREFIX = "settings.overlay.custom_position";
const EMPTY_DRAFTS: Record<Axis, string> = { x: "", y: "" };
const INPUT_CLASS = "w-[76px]";
const APPLY_CLASS =
  "h-[32px] shrink-0 rounded-full bg-fill px-[12px] text-label font-medium text-text-primary transition-colors hover:bg-fill-hover disabled:opacity-40";
const RESET_CLASS =
  "h-[32px] shrink-0 rounded-full border border-white/15 px-[12px] text-label font-medium text-text-primary transition-colors hover:bg-white/[0.06] disabled:opacity-40";

function parseCoord(raw: string): number | null {
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function OverlayCustomPositionControl({
  value,
  onApply,
  disabled = false,
}: OverlayCustomPositionControlProps) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState<Record<Axis, string>>(EMPTY_DRAFTS);

  // the draft wins while the user is typing; otherwise the stored coordinate shows through
  const shown = (axis: Axis): string => {
    const draft = drafts[axis];
    if (draft !== "") return draft;
    return value ? String(value[axis]) : "";
  };
  const clearDrafts = () => setDrafts(EMPTY_DRAFTS);
  const apply = () => {
    const x = parseCoord(shown("x"));
    const y = parseCoord(shown("y"));
    if (x === null || y === null) return;
    onApply({ x, y });
    clearDrafts();
  };
  const reset = () => {
    onApply(null);
    clearDrafts();
  };

  return (
    <div className="flex items-center gap-[8px]">
      {AXES.map((axis) => {
        const label = t(`${KEY_PREFIX}.${axis}`);
        return (
          <label
            key={axis}
            className="flex items-center gap-[6px] text-caption text-text-tertiary"
          >
            {label}
            <TextInput
              size="sm"
              inputMode="numeric"
              value={shown(axis)}
              disabled={disabled}
              placeholder="0"
              aria-label={label}
              className={INPUT_CLASS}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, [axis]: e.target.value }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") apply();
              }}
            />
          </label>
        );
      })}
      <button
        type="button"
        disabled={disabled}
        onClick={apply}
        className={APPLY_CLASS}
      >
        {t(`${KEY_PREFIX}.apply`)}
      </button>
      <button
        type="button"
        disabled={disabled || !value}
        onClick={reset}
        className={RESET_CLASS}
      >
        {t(`${KEY_PREFIX}.reset`)}
      </button>
    </div>
  );
}
