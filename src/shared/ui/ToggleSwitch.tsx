import { cn } from "@/shared/lib/utils";

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  /** "rd" paints the redesign switch (accent track, dark knob) used on redesigned screens */
  variant?: "default" | "rd";
}

const TRACK_CLASS = cn(
  "group relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border-0 p-0 select-none outline-none",
  "transition-colors duration-200 ease-out",
  "focus-visible:ring-2 focus-visible:ring-text-primary/25 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary",
);

const KNOB_CLASS = cn(
  "absolute inset-y-0 my-auto h-[18px] w-[18px] rounded-full",
  "transition-[left,width,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)]",
);

/** track colour and hover feedback; light is the deeper pistachio, dark the pale one */
function trackTone(checked: boolean, disabled: boolean): string {
  const onOff = checked
    ? "bg-accent-brand-text dark:bg-accent-brand"
    : "bg-black/[0.1] dark:bg-white/[0.1]";
  if (disabled) return cn(onOff, "cursor-not-allowed opacity-40");
  const hover = checked
    ? "hover:opacity-90"
    : "hover:bg-black/[0.14] dark:hover:bg-white/[0.14]";
  return cn(onOff, "cursor-pointer", hover);
}

/** knob position and colour; when on, dark gets a dark knob (white would vanish on the pale track) */
function knobLook(checked: boolean, disabled: boolean): string {
  if (checked) {
    return cn(
      "left-[18px] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] dark:bg-btn-primary-text",
      !disabled && "group-active:left-[14px]",
    );
  }
  return "left-[2px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] dark:bg-white/50 dark:shadow-none";
}

// Redesign look (rd tokens): a 44x24 track filled with the accent when on and a dark knob.
const RD_TRACK_CLASS = cn(
  "group relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full border-0 p-0 select-none outline-none",
  "transition-colors duration-200 ease-out",
  "focus-visible:ring-2 focus-visible:ring-rd-accent focus-visible:ring-offset-2 focus-visible:ring-offset-rd-surface-container",
);
const RD_KNOB_CLASS =
  "absolute top-1/2 h-[16px] w-[16px] -translate-y-1/2 rounded-full transition-[left,background-color] duration-200 ease-out";

function rdTrackTone(checked: boolean, disabled: boolean): string {
  const onOff = checked ? "bg-rd-accent" : "bg-rd-surface-highest";
  return disabled ? cn(onOff, "cursor-not-allowed opacity-40") : cn(onOff, "cursor-pointer");
}

function rdKnobLook(checked: boolean): string {
  return checked
    ? "left-[24px] bg-[#090812]"
    : "left-[4px] bg-[#F4F3FF] shadow-[0_1px_2px_rgba(9,8,18,0.25)]";
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  variant = "default",
}: ToggleSwitchProps) {
  const redesigned = variant === "rd";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={
        redesigned
          ? cn(RD_TRACK_CLASS, rdTrackTone(checked, disabled))
          : cn(TRACK_CLASS, trackTone(checked, disabled))
      }
    >
      <span
        aria-hidden
        className={
          redesigned
            ? cn(RD_KNOB_CLASS, rdKnobLook(checked))
            : cn(
                KNOB_CLASS,
                !disabled && "group-active:w-[22px]",
                knobLook(checked, disabled),
              )
        }
      />
    </button>
  );
}

export default ToggleSwitch;
