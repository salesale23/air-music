import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/shared/lib";
import { SMOOTH_EASE as EASE } from "@/shared/hooks/useTweenedNumber";
import { useHoverIntent, useSwapKey } from "@/shared/hooks";

export function StorageLocationPill({
  label,
  actionLabel,
  title,
  onClick,
  busy = false,
}: {
  label: string;
  actionLabel: string;
  title?: string;
  onClick: () => void;
  busy?: boolean;
}) {
  const { hovered, setHovered, cancelIntent, onPointerEnter, onPointerMove } =
    useHoverIntent();

  const active = hovered && !busy;
  const shown = active ? actionLabel : label;
  const swapKey = useSwapKey(shown);

  return (
    <button
      type="button"
      title={title}
      disabled={busy}
      aria-label={actionLabel}
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        cancelIntent();
        setHovered(false);
      }}
      onClick={() => {
        cancelIntent();
        setHovered(true);
        onClick();
      }}
      className={cn(
        "grid h-[30px] max-w-[220px] shrink-0 place-items-center overflow-hidden rounded-full border-0 px-[12px] text-body font-[500] tabular-nums whitespace-nowrap transition-colors duration-300",
        busy ? "cursor-default" : "cursor-pointer",
        active
          ? "bg-border-alpha-14 text-text-primary"
          : "bg-fill text-text-secondary",
      )}
    >
      {[label, actionLabel].map((text, index) => (
        <span
          key={index}
          aria-hidden
          className="invisible col-start-1 row-start-1 max-w-full truncate"
        >
          {text}
        </span>
      ))}
      <AnimatePresence initial={false}>
        <motion.span
          key={swapKey}
          className="col-start-1 row-start-1 max-w-full truncate"
          initial={{ y: "100%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{
            y: "-100%",
            opacity: 0,
            transition: {
              duration: 0.28,
              ease: EASE,
              opacity: { duration: 0.12 },
            },
          }}
          transition={{ duration: 0.28, ease: EASE }}
        >
          {shown}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
