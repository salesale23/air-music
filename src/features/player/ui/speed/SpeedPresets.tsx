import { useTranslation } from "@/languages";
import { PresetPills } from "@/shared/ui/PresetPills";

export interface SpeedPresetsProps {
  rate: number;
  onSelect: (rate: number) => void;
}

const PRESET_VALUES = [0.8, 0.9, 1.0, 1.15, 1.25, 1.35] as const;

export function SpeedPresets({ rate, onSelect }: SpeedPresetsProps) {
  const { t } = useTranslation();
  const presets = PRESET_VALUES.map((value) => ({
    label: value === 1 ? "x1.0" : `x${value}`,
    value,
    title:
      value === 0.8
        ? t("player.preset_slowed")
        : value === 1.0
          ? t("player.preset_normal")
          : value === 1.25
            ? t("player.preset_speedup")
            : value === 1.35
              ? t("player.preset_nightcore")
              : `x${value}`,
  }));

  return (
    <PresetPills
      options={presets}
      value={rate}
      onChange={onSelect}
      isActive={(option, current) => Math.abs(current - option) < 0.02}
    />
  );
}
