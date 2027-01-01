import type { CSSProperties } from "react";
import { RD_MATERIAL_PATHS } from "./materialPaths";
import { RD_CUSTOM_ICONS } from "./customIcons";

export type RdMaterialIconName = keyof typeof RD_MATERIAL_PATHS;
export type RdCustomIconName = keyof typeof RD_CUSTOM_ICONS;
export type RdIconName = RdMaterialIconName | RdCustomIconName;

export interface RdIconProps {
  name: RdIconName;
  /** pixel size of the square icon, defaults to 20 */
  size?: number;
  /** use the filled variant when the set provides one */
  filled?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Redesign icon: Material Symbols Outlined path data bundled in the app
 * (no icon font, no CDN) or a hand-drawn custom glyph, painted in currentColor.
 */
export function RdIcon({ name, size = 20, filled = false, className, style }: RdIconProps) {
  const key = filled ? name + "_fill1" : name;
  const material = RD_MATERIAL_PATHS[key] ?? RD_MATERIAL_PATHS[name];
  if (material) {
    return (
      <svg
        aria-hidden="true"
        focusable="false"
        width={size}
        height={size}
        viewBox="0 -960 960 960"
        fill="currentColor"
        className={className}
        style={{ flexShrink: 0, ...style }}
      >
        {material.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    );
  }
  const custom = RD_CUSTOM_ICONS[name as RdCustomIconName];
  if (custom) {
    return (
      <svg
        aria-hidden="true"
        focusable="false"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        style={{ flexShrink: 0, ...style }}
      >
        {custom}
      </svg>
    );
  }
  return null;
}

export function hasRdIcon(name: string): name is RdIconName {
  return name in RD_MATERIAL_PATHS || name in RD_CUSTOM_ICONS || name + "_fill1" in RD_MATERIAL_PATHS;
}

export default RdIcon;
