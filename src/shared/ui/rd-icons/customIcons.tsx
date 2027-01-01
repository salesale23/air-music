import type { ReactNode } from "react";

// Hand-drawn icons that Material Symbols does not provide, drawn on the same
// 24px grid with the same optical weight so they sit next to the Material set.
export const RD_CUSTOM_ICONS: Record<string, ReactNode> = {
  // Loop a passage (A-B repeat): "A" and "B" joined by a double arrow.
  loop_ab: (
    <g fill="currentColor">
      <text
        x="3.4"
        y="16.4"
        fontSize="8.6"
        fontWeight="700"
        fontFamily="'Inter', sans-serif"
        textAnchor="middle"
      >
        A
      </text>
      <text
        x="20.6"
        y="16.4"
        fontSize="8.6"
        fontWeight="700"
        fontFamily="'Inter', sans-serif"
        textAnchor="middle"
      >
        B
      </text>
      <path d="M6.6 13 9 10.6l.8.8-.7.7h5.8l-.7-.7.8-.8L17.4 13l-2.4 2.4-.8-.8.7-.7H9.1l.7.7-.8.8Z" />
    </g>
  ),
};
