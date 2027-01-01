import { AddLine, MinimizeLine } from "@mingcute/react";
import { cn } from "@/shared/lib";

export interface StepperRowProps {
  valueText: string;
  decreaseLabel: string;
  increaseLabel: string;
  canDecrease: boolean;
  canIncrease: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onReset?: () => void;
}

const stepButton =
  "flex h-[28px] w-[36px] items-center justify-center rounded-[6px] border-0 text-text-primary transition-colors bg-fill-hover hover:bg-black/[0.1] dark:hover:bg-white/[0.16] disabled:cursor-default disabled:opacity-40";

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={stepButton}>
      {children}
    </button>
  );
}

export function StepperRow({
  valueText,
  decreaseLabel,
  increaseLabel,
  canDecrease,
  canIncrease,
  onDecrease,
  onIncrease,
  onReset,
}: StepperRowProps) {
  return (
    <div className="flex items-center justify-between">
      <StepButton label={decreaseLabel} disabled={!canDecrease} onClick={onDecrease}>
        <MinimizeLine size={14} />
      </StepButton>
      <button
        type="button"
        onClick={onReset}
        disabled={!onReset}
        className={cn(
          "flex h-[28px] min-w-[64px] items-center justify-center rounded-[6px] border-0 px-[10px] text-body font-[600] tabular-nums text-text-primary",
          "bg-fill-hover",
          onReset ? "cursor-pointer" : "cursor-default",
        )}
      >
        {valueText}
      </button>
      <StepButton label={increaseLabel} disabled={!canIncrease} onClick={onIncrease}>
        <AddLine size={14} />
      </StepButton>
    </div>
  );
}
