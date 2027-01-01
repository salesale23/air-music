import { useCallback, useState, type MouseEvent } from "react";

export interface ContextMenuPosition {
  x: number;
  y: number;
}

export interface ContextMenuState {
  open: boolean;
  position: ContextMenuPosition | null;
  /** open at the pointer; ignores the event while `enabled` is false */
  onContextMenu: (event: MouseEvent) => void;
  /** for a menu's onOpenChange: closing forgets the position */
  onOpenChange: (open: boolean) => void;
  /** raw setter for callers that toggle the menu themselves */
  setOpen: (open: boolean) => void;
  setPosition: (position: ContextMenuPosition | null) => void;
}

/**
 * Right-click menu positioning shared by cards and rows. `enabled` says
 * whether there is anything to show (usually a non-empty item list).
 */
export function useContextMenu(enabled = true): ContextMenuState {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<ContextMenuPosition | null>(null);

  const onContextMenu = useCallback(
    (event: MouseEvent) => {
      if (!enabled) return;
      event.preventDefault();
      event.stopPropagation();
      setPosition({ x: event.clientX, y: event.clientY });
      setOpen(true);
    },
    [enabled],
  );

  const onOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setPosition(null);
  }, []);

  return { open, position, onContextMenu, onOpenChange, setOpen, setPosition };
}
