import {
  useCallback as useCb,
  useEffect as useEff,
  useRef as useBox,
  useState as useS,
} from "react";
import { useTranslation as useTr } from "@/languages";
import { api } from "@/shared/api";
import { showToast as toast } from "@/shared/ui";
import type {
  FriendPerson as Person,
  FriendRelation as Relation,
  VisitorFriendEntry as VisitorItem,
} from "../model/types";
import { FriendsModalShell as ModalShell } from "./FriendsModalShell";
import {
  PersonList as PeopleList,
  type LoadStatus as ListStatus,
} from "./PersonList";
import { VisitorRow as VisitorItemRow } from "./PersonRows";

interface VisitorFriendsModalProps {
  open: boolean;
  profileRef: string;
  ownerName: string;
  onClose: () => void;
  onOpenProfile: (person: Person) => void;
}

const PAGE_SIZE = 50;
const personFromEntry = (entry: VisitorItem) => entry.user;

/** new entries only: anything already listed under the same user id is skipped */
function appendUnseen(
  current: VisitorItem[],
  incoming: VisitorItem[],
): VisitorItem[] {
  const seen = new Set(current.map((entry) => entry.user.id));
  const additions = incoming.filter((entry) => !seen.has(entry.user.id));
  return additions.length === 0 ? current : [...current, ...additions];
}

export function VisitorFriendsModal({
  open,
  profileRef,
  ownerName,
  onClose,
  onOpenProfile,
}: VisitorFriendsModalProps) {
  const { t: tr } = useTr();
  const [entries, setEntries] = useS<VisitorItem[]>([]);
  const [total, setTotal] = useS(0);
  const [cursor, setCursor] = useS<string | null>(null);
  const [status, setStatus] = useS<ListStatus>("loading");
  const loadingMore = useBox(false);

  const load = useCb(async () => {
    setStatus("loading");
    try {
      const page = await api.listProfileFriends(profileRef, {
        limit: PAGE_SIZE,
      });
      setEntries(page.items);
      setTotal(page.total);
      setCursor(page.nextCursor);
      setStatus("ready");
    } catch {
      setStatus("failed");
    }
  }, [profileRef]);

  useEff(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  const loadMore = useCb(async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const from = cursor;
    try {
      const page = await api.listProfileFriends(profileRef, {
        limit: PAGE_SIZE,
        cursor: from,
      });
      setEntries((current) => appendUnseen(current, page.items));
      setCursor(page.nextCursor);
    } catch {
      setCursor(from);
    } finally {
      loadingMore.current = false;
    }
  }, [cursor, profileRef]);

  const setRelation = useCb((userId: string, friendship: Relation) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.user.id === userId ? { ...entry, friendship } : entry,
      ),
    );
  }, []);

  /** shows the expected relationship at once, then replaces it with what the server answered */
  const changeRelation = useCb(
    async (
      userId: string,
      previous: Relation | null,
      optimistic: Relation,
      submit: () => Promise<Relation>,
    ) => {
      setRelation(userId, optimistic);
      try {
        const settled = await submit();
        setRelation(userId, settled);
      } catch {
        setRelation(userId, previous ?? "none");
        toast(tr("friends.action_failed"), "error");
      }
    },
    [setRelation, tr],
  );

  const addFriend = useCb(
    (userId: string) =>
      changeRelation(userId, "none", "sent", async () => {
        const { status: answer } = await api.sendFriendRequest(userId);
        return answer === "friends" ? "friends" : "sent";
      }),
    [changeRelation],
  );

  const acceptFriend = useCb(
    (userId: string) =>
      changeRelation(userId, "received", "friends", async () => {
        await api.acceptFriendRequest(userId);
        return "friends";
      }),
    [changeRelation],
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={tr("friends.visitor_title", { name: ownerName })}
      count={total}
    >
      <PeopleList
        items={entries}
        personOf={personFromEntry}
        renderRow={(entry) => (
          <VisitorItemRow
            key={entry.user.id}
            entry={entry}
            onAdd={addFriend}
            onAccept={acceptFriend}
            onOpen={onOpenProfile}
          />
        )}
        status={status}
        hasMore={cursor !== null}
        onLoadMore={loadMore}
        onRetry={load}
        emptyTitle={tr("friends.empty_visitor")}
        emptyText=""
      />
    </ModalShell>
  );
}
