import { useMemo } from "react";
import { useTranslation } from "@/languages";
import {
  FriendsModalShell,
  PersonList,
  RoomMemberRow,
  type FriendPerson,
} from "@/features/friends";

interface RoomMembersModalProps {
  open: boolean;
  onClose: () => void;
  host: FriendPerson;
  members: FriendPerson[];
  memberCount: number;
  controllerIds: ReadonlySet<string>;
  onToggleControl: (userId: string) => void;
  onRemove: (userId: string) => void;
}

function samePerson(person: FriendPerson): FriendPerson {
  return person;
}

const noop = () => undefined;

export function RoomMembersModal({
  open,
  onClose,
  host,
  members,
  memberCount,
  controllerIds,
  onToggleControl,
  onRemove,
}: RoomMembersModalProps) {
  const { t } = useTranslation();
  const people = useMemo(() => [host, ...members], [host, members]);
  const title = t("player.room.members");

  return (
    <FriendsModalShell
      open={open}
      onClose={onClose}
      title={title}
      count={memberCount + 1}
    >
      <div className="-mx-2 -mb-2 overflow-hidden px-2 pb-2">
        <PersonList
          items={people}
          personOf={samePerson}
          renderRow={(person) => (
            <RoomMemberRow
              key={person.id}
              person={person}
              isHost={person.id === host.id}
              hasControl={controllerIds.has(person.id)}
              onToggleControl={onToggleControl}
              onRemove={onRemove}
            />
          )}
          status="ready"
          hasMore={false}
          onLoadMore={noop}
          onRetry={noop}
          emptyTitle={title}
          emptyText=""
        />
      </div>
    </FriendsModalShell>
  );
}
