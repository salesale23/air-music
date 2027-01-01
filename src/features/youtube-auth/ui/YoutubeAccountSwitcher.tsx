import * as react from "react";
import * as mingcute from "@mingcute/react";
import { useTranslation as translate } from "@/languages";
import {
  DropdownMenu as MenuPanel,
  type DropdownMenuItem as MenuEntry,
} from "@/shared/ui";
import { AppImage as Picture } from "@/features/covers";
import {
  selectYoutubePageId as selectPageId,
  type YoutubeAccount as AccountRecord,
} from "@/shared/youtube";

const { useState } = react;
const { DownLine: CaretIcon, User1Line: PersonIcon } = mingcute;

type SwitcherModel = {
  accounts: AccountRecord[];
};

type AvatarModel = {
  photoUrl?: string;
};

const AVATAR_BOX =
  "relative flex size-[20px] items-center justify-center overflow-hidden rounded-full bg-fill";
const TRIGGER_BUTTON =
  "flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-text-secondary transition-colors hover:bg-fill hover:text-text-primary";

function UserAvatarBadge({ photoUrl }: AvatarModel) {
  return (
    <span className={AVATAR_BOX}>
      {photoUrl ? (
        <Picture src={photoUrl} alt="" fill />
      ) : (
        <PersonIcon size={13} />
      )}
    </span>
  );
}

const accountKey = (account: AccountRecord) => account.pageId ?? "primary";

export default function YoutubeAccountSwitcher({ accounts }: SwitcherModel) {
  const { t: tr } = translate();
  const [expanded, setExpanded] = useState(false);

  const items: MenuEntry[] = accounts.map((acct) => ({
    id: accountKey(acct),
    label: acct.name,
    icon: <UserAvatarBadge photoUrl={acct.photoUrl} />,
    active: acct.isSelected,
    onClick: () => {
      if (!acct.isSelected) selectPageId(acct.pageId ?? null);
    },
  }));

  return (
    <MenuPanel
      open={expanded}
      onOpenChange={setExpanded}
      items={items}
      trigger={
        <button
          type="button"
          aria-label={tr("settings.youtube.section_account")}
          aria-expanded={expanded}
          className={TRIGGER_BUTTON}
        >
          <CaretIcon
            size={16}
            className={"transition-transform " + (expanded ? "rotate-180" : "")}
          />
        </button>
      }
    />
  );
}
