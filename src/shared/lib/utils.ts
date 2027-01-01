import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// the design token scales from globals.css; without them twMerge reads
// text-body / text-rd-label-lg as a text color and drops them next to a
// colour class (which is how the Settings labels lost their size and weight)
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "caption",
        "body",
        "label",
        "title",
        "heading",
        "rd-display-lg",
        "rd-headline-lg",
        "rd-headline-md",
        "rd-title-md",
        "rd-body-md",
        "rd-label-lg",
        "rd-label-sm",
        "rd-mono-sm",
      ],
      font: ["rd-display", "rd-mono"],
      radius: ["control", "item", "panel", "rd-sm", "rd-md", "rd-lg", "rd-xl"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** 0–1 clamp for levels, progress and other unit values */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}