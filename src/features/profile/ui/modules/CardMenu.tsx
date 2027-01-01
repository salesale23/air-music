import DropdownMenu, { type DropdownMenuItem } from "@/shared/ui/DropdownMenu";

interface CardMenuProps {
  items: DropdownMenuItem[];
  position: { x: number; y: number } | null;
  onClose: () => void;
}

/** the pointer menu for a card; an owner with no options gets no menu at all */
export function CardMenu({ items, position, onClose }: CardMenuProps) {
  if (items.length === 0) return null;

  const handleOpenChange = (next: boolean) => {
    if (next) return;
    onClose();
  };

  return (
    <DropdownMenu
      trigger={<span />}
      items={items}
      open={position !== null}
      onOpenChange={handleOpenChange}
      position={position}
      solid
    />
  );
}
