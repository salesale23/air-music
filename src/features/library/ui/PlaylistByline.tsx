import { UserAvatar } from "@/shared/ui";
import { mediaUrl } from "@/shared/api";
import { requestOpenProfile } from "@/shared/utils/openProfile";

// Class tokens and sizes for the playlist byline row and its button.
const ROW_CLASS =
  "flex min-w-0 items-center gap-[6px] text-body text-text-secondary";
const PREFIX_CLASS = "shrink-0";
const BUTTON_TYPE = "button";
const BUTTON_BASE_CLASS = `-my-[4px] flex h-[28px] min-w-0 items-center gap-[6px] rounded-full border-0 bg-transparent pr-[10px] pl-[4px] font-[500] text-text-primary outline-none transition-[background-color,scale] duration-200 ease-out enabled:cursor-pointer enabled:hover:bg-black/[0.07] enabled:focus-visible:bg-black/[0.07] enabled:active:scale-[0.97] dark:enabled:hover:bg-white/[0.12] dark:enabled:focus-visible:bg-white/[0.12]`;
const OFFSET_WITH_PREFIX = "-ml-[2px]";
const OFFSET_NO_PREFIX = "-ml-[4px]";
const AVATAR_SIZE = 20;
const AVATAR_CLASS = "!rounded-full !border-0";
const NAME_CLASS = "truncate";

export interface PlaylistPerson {
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export function PlaylistByline({
  person,
  prefix,
}: {
  person: PlaylistPerson;
  prefix?: string;
}) {
  const name = person.displayName || person.username;
  if (!name) return null;
  const username = person.username;

  const openProfile = () => {
    if (username) requestOpenProfile(username);
  };

  const avatarUser = {
    ...person,
    avatarUrl: person.avatarUrl ? mediaUrl(person.avatarUrl) : null,
  };
  const offsetClass = prefix ? OFFSET_WITH_PREFIX : OFFSET_NO_PREFIX;
  const buttonClass = `${BUTTON_BASE_CLASS} ${offsetClass}`;

  return (
    <div className={ROW_CLASS}>
      {prefix && <span className={PREFIX_CLASS}>{prefix}</span>}
      <button
        type={BUTTON_TYPE}
        disabled={!username}
        onClick={openProfile}
        className={buttonClass}
      >
        <UserAvatar
          user={avatarUser}
          size={AVATAR_SIZE}
          className={AVATAR_CLASS}
        />
        <span className={NAME_CLASS}>{name}</span>
      </button>
    </div>
  );
}
