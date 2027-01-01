import { forwardRef as forward } from "react";
import {
  motion as M,
  type HTMLMotionProps as MotionButtonProps,
} from "framer-motion";
import { cn as joinClass } from "@/shared/lib";

const PUSH_SPRING = { type: "spring", stiffness: 320, damping: 20 } as const;
const BASE_BUTTON =
  "flex cursor-pointer items-center justify-center gap-1.5 border-0 font-[500] transition-[background-color,color,opacity,filter] duration-150 disabled:cursor-default";

export type PressTone = "plain" | "strong" | "solid" | "primary";

/**
 * Filled surfaces, no glass: plain sits on a card, solid floats over images.
 * Also used by the notice pill button for its primary and plain states.
 */
export const PRESS_TONE_CLASS: Record<PressTone, string> = {
  plain:
    "bg-fill-hover text-text-secondary hover:bg-fill-strong hover:text-text-primary",
  strong: "bg-fill-hover text-text-primary hover:bg-fill-strong",
  solid:
    "bg-bg-elevated text-text-primary shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:brightness-125",
  primary: "bg-btn-primary-bg text-btn-primary-text hover:opacity-90",
};

export interface PressProps extends MotionButtonProps<"button"> {
  tone?: PressTone;
}

/** a filled button: hover deepens the fill, press squeezes it slightly */
export const Press = forward<HTMLButtonElement, PressProps>(
  function PressButton(
    { tone = "plain", className, disabled, type = "button", ...rest },
    ref,
  ) {
    return (
      <M.button
        ref={ref}
        type={type}
        disabled={disabled}
        // hover only changes the fill; the press is a light squeeze
        whileTap={disabled ? undefined : { scale: 0.97 }}
        transition={PUSH_SPRING}
        className={joinClass(BASE_BUTTON, PRESS_TONE_CLASS[tone], className)}
        {...rest}
      />
    );
  },
);

Press.displayName = "Press";
