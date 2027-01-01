import { useState, type MouseEvent, type ReactNode } from "react";
import { EyeCloseLine, EyeLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import DropdownMenu from "@/shared/ui/DropdownMenu";

// Menu identity, label keys, icon size and class tokens.
const MENU_ITEM_ID = "sidebar-visibility";
const HIDE_LABEL_KEY = "library.sidebar.hide";
const SHOW_LABEL_KEY = "library.sidebar.show";
const ICON_SIZE = 15;
const ROOT_CLASS = "relative";
const ANCHOR_CLASS = "absolute left-0 top-0 h-0 w-0";

export function SidebarVisibilityMenu({
  shown,
  onChange,
  children,
}: {
  shown: boolean;
  onChange: (shown: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );

  const openMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    setPosition({ x: event.clientX, y: event.clientY });
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) setPosition(null);
  };

  const labelKey = shown ? HIDE_LABEL_KEY : SHOW_LABEL_KEY;
  const menuItems = [
    {
      id: MENU_ITEM_ID,
      label: t(labelKey),
      icon: shown ? (
        <EyeCloseLine size={ICON_SIZE} />
      ) : (
        <EyeLine size={ICON_SIZE} />
      ),
      onClick: () => onChange(!shown),
    },
  ];

  return (
    <div className={ROOT_CLASS} onContextMenu={openMenu}>
      {children}
      {/* Out of flow so the inline anchor does not add a text line under the card. */}
      <div className={ANCHOR_CLASS}>
        <DropdownMenu
          trigger={<span />}
          items={menuItems}
          open={position !== null}
          onOpenChange={handleOpenChange}
          position={position}
        />
      </div>
    </div>
  );
}
