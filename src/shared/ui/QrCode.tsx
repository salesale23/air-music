import { useMemo } from "react";
import { encode } from "uqr";
import { cn } from "@/shared/lib";

export interface QrCodeProps {
  value: string;
  className?: string;
  label?: string;
}

const ECC_LEVEL = "M" as const;
const QUIET_ZONE = 0;

/** one compact `M x y h1 v1 h-1 z` sub-path per dark module */
function modulesPath(data: boolean[][]): string {
  const parts: string[] = [];
  for (let y = 0; y < data.length; y += 1) {
    const row = data[y];
    for (let x = 0; x < row.length; x += 1) {
      if (row[x]) parts.push(`M${x} ${y}h1v1h-1z`);
    }
  }
  return parts.join("");
}

export default function QrCode({ value, className, label }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: ECC_LEVEL, border: QUIET_ZONE });
    return { size: qr.size, path: modulesPath(qr.data) };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? value}
      shapeRendering="crispEdges"
      className={cn("block", className)}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
