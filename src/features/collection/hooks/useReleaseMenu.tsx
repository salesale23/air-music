import { type ReactNode } from "react";
import DropdownMenu, { type DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import { useContextMenu } from "@/shared/hooks";

/** Right-click menu for a release card: nothing to show when there are no items. */
export function useReleaseMenu(items: DropdownMenuItem[]): {
  menu: ReactNode;
  onContextMenu: (e: React.MouseEvent) => void;
} {
  const contextMenu = useContextMenu(items.length > 0);
  const menu =
    items.length > 0 ? (
      <DropdownMenu
        trigger={<span />}
        items={items}
        open={contextMenu.open}
        onOpenChange={contextMenu.onOpenChange}
        position={contextMenu.position}
      />
    ) : null;
  return { menu, onContextMenu: contextMenu.onContextMenu };
}
