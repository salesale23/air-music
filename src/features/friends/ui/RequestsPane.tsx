import type { ReactNode as Node } from "react";
import { AnimatePresence as Presence } from "framer-motion";
import IconTray from "~icons/ph/tray-bold";
import { useTranslation as useTr } from "@/languages";
import { useEdgeFade as useScrollEdges } from "../hooks/useEdgeFade";
import type {
  FriendPerson as Person,
  RequestEntry as RequestItem,
} from "../model/types";
import {
  EmptyState as EmptyList,
  FailedState as FailedList,
  SkeletonRows as SkeletonList,
  type LoadStatus as ListStatus,
} from "./PersonList";
import {
  IncomingRow as IncomingRequestRow,
  OutgoingRow as OutgoingRequestRow,
} from "./PersonRows";

export interface IncomingItem {
  entry: RequestItem;
  accepted: boolean;
}

interface RequestsPaneProps {
  incoming: IncomingItem[];
  outgoing: RequestItem[];
  status: ListStatus;
  onAccept: (userId: string) => void;
  onDecline: (userId: string) => void;
  onCancel: (userId: string) => void;
  onUndo?: (userId: string) => void;
  onOpen?: (person: Person) => void;
  onRetry: () => void;
}

const GROUP_HEADING =
  "mt-3 mb-1 flex items-center gap-1.5 px-2 text-caption font-[500] text-text-tertiary first:mt-1";
const GROUP_COUNT = "tabular-nums opacity-70";
const GROUP_BODY = "relative flex flex-col gap-0.5";
const SCROLL_BOX = "mt-2 -mx-2 -mb-2 max-h-[420px] overflow-y-auto";
const PANE_BOX = "flex flex-col";

function GroupHeading({ title, count }: { title: string; count: number }) {
  return (
    <div className={GROUP_HEADING}>
      <span>{title}</span>
      <span className={GROUP_COUNT}>{count}</span>
    </div>
  );
}

/** a titled group of request rows; hidden entirely when it has no rows */
function RequestGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: Node;
}) {
  const hasRows = count > 0;
  if (!hasRows) return null;
  return (
    <>
      <GroupHeading title={title} count={count} />
      <div className={GROUP_BODY}>
        <Presence initial={false}>{children}</Presence>
      </div>
    </>
  );
}

export function RequestsPane({
  incoming,
  outgoing,
  status,
  onAccept,
  onDecline,
  onCancel,
  onOpen,
  onRetry,
}: RequestsPaneProps) {
  const { t: tr } = useTr();
  const fade = useScrollEdges();
  const pendingIncoming = incoming.filter((item) => item.accepted === false);
  const pendingCount = pendingIncoming.length;
  const outgoingCount = outgoing.length;
  const noRows = pendingCount + outgoingCount === 0;

  if (status === "loading" && noRows) return <SkeletonList />;
  if (status === "failed" && noRows) return <FailedList onRetry={onRetry} />;
  if (noRows) {
    return (
      <EmptyList
        icon={<IconTray width={22} height={22} />}
        title={tr("friends.empty_requests_title")}
        text={tr("friends.empty_requests_text")}
      />
    );
  }

  return (
    <div
      ref={fade.ref}
      style={fade.style}
      onScroll={fade.onScroll}
      className={SCROLL_BOX}
    >
      <div className={PANE_BOX}>
        <RequestGroup
          title={tr("friends.section_incoming")}
          count={pendingCount}
        >
          {pendingIncoming.map((item) => (
            <IncomingRequestRow
              key={item.entry.user.id}
              entry={item.entry}
              onAccept={onAccept}
              onDecline={onDecline}
              onOpen={onOpen}
            />
          ))}
        </RequestGroup>
        <RequestGroup
          title={tr("friends.section_outgoing")}
          count={outgoingCount}
        >
          {outgoing.map((entry) => (
            <OutgoingRequestRow
              key={entry.user.id}
              entry={entry}
              onCancel={onCancel}
              onOpen={onOpen}
            />
          ))}
        </RequestGroup>
      </div>
    </div>
  );
}
