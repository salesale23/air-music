import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/shared/lib";

export interface TextInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size"
> {
  icon?: ReactNode;
  rightSlot?: ReactNode;
  size?: "default" | "sm";
  variant?: "default" | "transparent";
  hasError?: boolean;
}

type Size = NonNullable<TextInputProps["size"]>;

const SIZE_CLASSES: Record<Size, string> = {
  default: "h-[44px] px-[14px] text-label",
  sm: "h-[36px] px-[12px] text-body",
};

const FRAME_CLASS =
  "group flex items-center gap-[10px] rounded-item border transition-[background-color,border-color,box-shadow] duration-200";

const INPUT_CLASS =
  "w-full bg-transparent border-none p-0 text-[inherit] font-[400] text-text-primary placeholder:text-text-tertiary outline-none disabled:cursor-not-allowed [&::-ms-reveal]:hidden [&::-ms-clear]:hidden [&:-webkit-autofill]:shadow-[0_0_0_1000px_var(--bg-primary)_inset] [&:-webkit-autofill]:[-webkit-text-fill-color:var(--text-primary)]";

const TRANSPARENT_BORDER_CLASS =
  "border-black/15 dark:border-white/20 hover:border-black/25 dark:hover:border-white/35 focus-within:border-black/25 dark:focus-within:border-white/30";

interface SurfaceClasses {
  fill: string;
  border: string;
}

/** fill and border for the three looks: error takes over, then transparent, then the plain fill */
function surfaceClasses(
  hasError: boolean,
  transparent: boolean,
): SurfaceClasses {
  if (hasError) {
    return { fill: "!bg-red-500/[0.12]", border: "!border-red-500/50" };
  }
  if (transparent) {
    return { fill: "bg-transparent", border: TRANSPARENT_BORDER_CLASS };
  }
  return { fill: "bg-fill", border: "border-transparent" };
}

const TextInput = forwardRef<HTMLInputElement, TextInputProps>(
  (
    {
      icon,
      rightSlot,
      size = "default",
      variant = "default",
      hasError = false,
      className = "",
      disabled,
      ...props
    },
    ref,
  ) => {
    const surface = surfaceClasses(hasError, variant === "transparent");

    return (
      <div
        className={cn(
          FRAME_CLASS,
          surface.fill,
          surface.border,
          disabled && "opacity-50 pointer-events-none",
          SIZE_CLASSES[size],
          className,
        )}
      >
        {icon && <span className="shrink-0 text-text-secondary">{icon}</span>}
        <input
          ref={ref}
          disabled={disabled}
          className={INPUT_CLASS}
          style={{
            letterSpacing: "0",
            lineHeight: "normal",
          }}
          {...props}
        />
        {rightSlot && (
          <div className="shrink-0 flex items-center">{rightSlot}</div>
        )}
      </div>
    );
  },
);

TextInput.displayName = "TextInput";

export default TextInput;
