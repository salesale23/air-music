import { useId } from "react";

// SVG frame, mask colors and path geometry for the local files glyph.
const VIEW_BOX = "220 220 560 560";
const NO_FILL = "none";
const MASK_UNITS = "userSpaceOnUse";
const FRAME = "220";
const FRAME_SIZE = "560";
const MASK_FILL = "white";
const SYMBOL_FILL = "black";
const FOLDER_FILL = "currentColor";
const SYMBOL_TRANSFORM = "translate(365 401) scale(10)";
const SYMBOL_PATH =
  "M18.633 9.177 14 10.72v6.78a4.5 4.5 0 1 1-2-3.743V6.442a3 3 0 0 1 2.051-2.846l3.975-1.325A1.5 1.5 0 0 1 20 3.694v3.585a2 2 0 0 1-1.367 1.898";
const FOLDER_PATH =
  "M300 320H418C426.5 320 434.4 324.3 439 331.4L460 364H700C722.1 364 740 381.9 740 404V640C740 662.1 722.1 680 700 680H300C277.9 680 260 662.1 260 640V360C260 337.9 277.9 320 300 320Z";
const MASK_ID_STRIP = /[^a-zA-Z0-9-]/g;
const MASK_ID_PREFIX = `local-files-`;

export default function LocalFilesIcon({ size = 18 }: { size?: number }) {
  const rawId = useId();
  const maskId = `${MASK_ID_PREFIX}${rawId.replace(MASK_ID_STRIP, "")}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox={VIEW_BOX}
      fill={NO_FILL}
      aria-hidden
    >
      <mask
        id={maskId}
        maskUnits={MASK_UNITS}
        x={FRAME}
        y={FRAME}
        width={FRAME_SIZE}
        height={FRAME_SIZE}
      >
        <rect
          x={FRAME}
          y={FRAME}
          width={FRAME_SIZE}
          height={FRAME_SIZE}
          fill={MASK_FILL}
        />
        <path transform={SYMBOL_TRANSFORM} d={SYMBOL_PATH} fill={SYMBOL_FILL} />
      </mask>
      <path mask={`url(#${maskId})`} d={FOLDER_PATH} fill={FOLDER_FILL} />
    </svg>
  );
}
