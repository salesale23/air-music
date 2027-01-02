import { MorphIcon } from "morphicons/react";
import type { IconNode } from "morphicons/react";
import { useAnimationsEnabled } from "@/shared/lib/animations";

// lucide `user` and `users` (ISC), circles written as arcs so both are paths
const HOST_ICON: IconNode = [
  ["path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }],
  ["path", { d: "M8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0" }],
];

const SHARED_ICON: IconNode = [
  ["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
  ["path", { d: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0" }],
  ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }],
  ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }],
];

interface RoomControlMorphIconProps {
  shared: boolean;
  size: number;
}

export function RoomControlMorphIcon({
  shared,
  size,
}: RoomControlMorphIconProps) {
  const reducedMotion = useAnimationsEnabled() ? "never" : "always";
  return (
    <MorphIcon
      icon={shared ? SHARED_ICON : HOST_ICON}
      size={size}
      spring="snappy"
      reducedMotion={reducedMotion}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}
