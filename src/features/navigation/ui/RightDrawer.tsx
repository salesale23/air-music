import { formatArtists as formatArtistLine } from "@/shared/api/track";
import {
  useState as useS,
  useEffect as useEff,
  useRef as useBox,
  memo as memoize,
  useCallback as useCb,
  useMemo as useMem,
} from "react";
import { useReducedMotion as usePrefersReducedMotion } from "framer-motion";
import { Back2Line as IconBack } from "@mingcute/react";
import { useLowQualityMode as useLowQuality } from "@/shared/lib/lowQuality";
import {
  usePlayerState as useQueueState,
  usePlayerStore as usePlayerData,
  playerEngine as audioEngine,
  isRadioContext as fromRadio,
  nextRepeatMode as followingRepeat,
} from "@/features/player";
import TrackCard from "@/features/player/ui/SongCardWithMenu";
import { useTranslation as useTr } from "@/languages";
import {
  FloatingDragCard as DragPreview,
  showToast as notify,
} from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useListReorder as useDragReorder } from "@/shared/hooks";
import DrawerTop from "./RightDrawerHeader";
import { useAuthStore as useAuth } from "@/features/auth";
import { useFriendsStore as useFriendsData } from "@/features/friends";
import { userDisplayName as displayNameOf } from "@/entities/user";
import RoomPanel, {
  QueueRoomCardSkeleton as RoomPanelSkeleton,
  type QueueRoomCardProps as RoomProps,
} from "./QueueRoomCard";
import {
  SharedAirAddedBy as AddedByLabel,
  SharedAirCard as RoomBanner,
  SharedAirGuestQueue as GuestQueueList,
  useSharedAirStore as useRoomStore,
} from "@/features/shared-air";
import { sharedAirItemIdOf as airItemId } from "@/features/shared-air/lib/sharedAirTracks";
import { sharedAirResultKey as airErrorKey } from "@/features/shared-air/lib/sharedAirMessages";
import { formatTrackLength } from "@/shared/utils/formatTime";

// 56 px row + 4 px gap between rows (matches the row wrapper py-[2px])
const ROW_STEP = 60;
const PAGE_LIMIT = 50;
const AHEAD_COUNT = 30;
const BEHIND_COUNT = 25;
// 16 px list top padding + 2 px row wrapper inset
const ROW_TOP = 18;
const FALLBACK_HEIGHT = 500;
const FADE_DUR = 180;
const SHIFT_WAIT = 90;
const SHIFT_DUR = 260;
const REMOVE_SPAN = SHIFT_WAIT + SHIFT_DUR;
const CALM_CURVE = "cubic-bezier(0.22, 1, 0.36, 1)";
const RESTORE_WAIT = SHIFT_DUR - SHIFT_WAIT;
const DRAG_MOTION = "transform 180ms cubic-bezier(0.2, 0, 0, 1)";
const FADE_OUT_TWEEN = `transform ${FADE_DUR}ms ${CALM_CURVE}, opacity ${FADE_DUR}ms ${CALM_CURVE}, filter ${FADE_DUR}ms ${CALM_CURVE}`;
const RESTORE_TWEEN = `transform ${FADE_DUR}ms ${CALM_CURVE} ${RESTORE_WAIT}ms, opacity ${FADE_DUR}ms ${CALM_CURVE} ${RESTORE_WAIT}ms, filter ${FADE_DUR}ms ${CALM_CURVE} ${RESTORE_WAIT}ms`;
const SHIFT_TWEEN = `transform ${SHIFT_DUR}ms ${CALM_CURVE} ${SHIFT_WAIT}ms`;
const MASK_STYLE = {
  maskImage:
    "linear-gradient(to bottom, transparent 0px, black 18px, black 100%)",
  transition: "mask-image 200ms ease, -webkit-mask-image 200ms ease",
  WebkitMaskImage:
    "linear-gradient(to bottom, transparent 0px, black 18px, black 100%)",
};

interface RestoreStep {
  index: number;
  phase: "start" | "run";
}

interface RowAnim {
  draggingNow: boolean;
  draggedRow: number | null;
  dropRow: number | null;
  removingRow: number | null;
  restoring: RestoreStep | null;
}

function centerScrollTarget(container: HTMLDivElement, currentIndex: number) {
  const viewport = container.clientHeight || FALLBACK_HEIGHT;
  const rowCentre = ROW_TOP + currentIndex * ROW_STEP + ROW_STEP / 2;
  return Math.max(0, Math.round(rowCentre - viewport / 2));
}

function rowsLimitFor(index: number): number {
  return Math.ceil((index + AHEAD_COUNT) / PAGE_LIMIT) * PAGE_LIMIT;
}

/** row keys stay stable while a duplicate id occupies several positions */
function stableRowKeys(items: { id: string }[]): string[] {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const seen = counts.get(item.id) ?? 0;
    counts.set(item.id, seen + 1);
    return `${item.id}#${seen}`;
  });
}

function artistLineFor(track: { artists?: unknown }): string {
  return formatArtistLine(track.artists as never);
}

function draggedShift(
  index: number,
  draggedRow: number | null,
  dropRow: number | null,
  draggingNow: boolean,
): number {
  const active =
    draggingNow &&
    draggedRow !== null &&
    dropRow !== null &&
    index !== draggedRow;
  if (!active) return 0;
  if (draggedRow < dropRow) {
    return index > draggedRow && index <= dropRow ? -ROW_STEP : 0;
  }
  return index >= dropRow && index < draggedRow ? ROW_STEP : 0;
}

function shiftForRow(
  index: number,
  state: RowAnim,
  restoreBeginning: boolean,
  restoreUnderneath: boolean,
): number {
  let shift = draggedShift(
    index,
    state.draggedRow,
    state.dropRow,
    state.draggingNow,
  );
  if (state.removingRow !== null && index > state.removingRow) {
    shift = -ROW_STEP;
  }
  if (restoreUnderneath && restoreBeginning) shift = -ROW_STEP;
  return shift;
}

interface RowTransitionFlags {
  draggingNow: boolean;
  hasRestore: boolean;
  restoreBeginning: boolean;
  restoreAtRow: boolean;
  restoreUnderneath: boolean;
  removingThis: boolean;
  removingRow: number | null;
}

function transitionForRow(spec: RowTransitionFlags): string | undefined {
  if (spec.draggingNow) return DRAG_MOTION;
  if (spec.hasRestore) {
    if (spec.restoreBeginning) return "none";
    if (spec.restoreAtRow) return RESTORE_TWEEN;
    if (spec.restoreUnderneath) {
      return `transform ${SHIFT_DUR}ms ${CALM_CURVE}`;
    }
    return undefined;
  }
  if (spec.removingThis) return FADE_OUT_TWEEN;
  if (spec.removingRow !== null) return SHIFT_TWEEN;
  return undefined;
}

function transformForRow(
  isHidden: boolean,
  offsetY: number,
): string | undefined {
  if (isHidden) return "translateX(-6px) scale(0.98)";
  if (offsetY) return `translateY(${offsetY}px)`;
  return undefined;
}

function addedByLookup(
  ownedByHost: Record<string, { name: string }> | null | undefined,
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!ownedByHost) return map;
  const ids = Object.keys(ownedByHost);
  for (const entryId of ids) {
    const entry = ownedByHost[entryId]!;
    map[entryId] = entry.name;
  }
  return map;
}

interface QueueRowsProps {
  queue: any[];
  queueLimit: number;
  currentIndex: number;
  playbackContext: any;
  playbackContextCover: any;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Shared Air: guest-added songs in this queue, entryId -> who added it */
  addedByByItemId: Record<string, string>;
}

const QueueList = memoize(function QueueList({
  queue,
  queueLimit,
  currentIndex,
  playbackContext,
  playbackContextCover,
  scrollContainerRef,
  addedByByItemId,
}: QueueRowsProps) {
  const { t: tr } = useTr();
  const reduceMotion = usePrefersReducedMotion() || useLowQuality();
  const maxRows = Math.max(
    queueLimit,
    currentIndex >= 0 ? currentIndex + BEHIND_COUNT : 0,
  );
  const rows = useMem(() => queue.slice(0, maxRows), [queue, maxRows]);
  const keysForRows = useMem(() => stableRowKeys(rows), [rows]);

  const listBoxRef = useBox<HTMLDivElement>(null);
  const [removingRow, setRemovingRow] = useS<number | null>(null);
  const [restoring, setRestore] = useS<RestoreStep | null>(null);

  const reorderQueue = useCb((fromIndex: number, toIndex: number) => {
    audioEngine.reorderQueue(fromIndex, toIndex);
  }, []);

  const animateRestore = useCb(
    (index: number) => {
      if (reduceMotion) return;
      setRestore({ index, phase: "start" });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setRestore({ index, phase: "run" }));
      });
      window.setTimeout(() => setRestore(null), REMOVE_SPAN + 60);
    },
    [reduceMotion],
  );

  // slide the row out to the left, then drop it once the animation is done
  const removeRow = useCb(
    (index: number, id: string) => {
      setRemovingRow(index);
      window.setTimeout(
        () => {
          const freshQueue = usePlayerData.getState().queue;
          const targetTrack = freshQueue[index];
          // the queue may have changed during the animation: only remove that same track
          const rollback =
            targetTrack?.id === id ? audioEngine.removeFromQueue(index) : null;
          if (targetTrack && rollback) {
            const toastText = targetTrack.artists
              ? `${targetTrack.title} — ${artistLineFor(targetTrack)}`
              : targetTrack.title;
            notify(tr("common.removed_from_queue"), "checkmark", {
              action: {
                icon: <IconBack size={14} />,
                label: tr("common.undo"),
                onClick: () => {
                  rollback();
                  const returnedTrack = usePlayerData.getState().queue[index];
                  if (returnedTrack?.id === id) animateRestore(index);
                },
              },
              description: toastText,
            });
          }
          setRemovingRow(null);
        },
        reduceMotion ? 0 : REMOVE_SPAN,
      );
    },
    [reduceMotion, tr, animateRestore],
  );

  const {
    isDragging: draggingNow,
    dragIndex: draggedRow,
    dropIndex: dropRow,
    draggedItem,
    pointerPos,
    grabOffset,
    itemWidth,
    handleCardGrab,
  } = useDragReorder<any>({
    items: rows,
    scrollContainerRef,
    listContainerRef: listBoxRef,
    itemHeight: ROW_STEP,
    onReorder: reorderQueue,
    edgeThreshold: ROW_STEP,
    maxScrollSpeed: 18,
  });

  const animState: RowAnim = {
    restoring,
    removingRow,
    dropRow,
    draggedRow,
    draggingNow,
  };

  const dropSlot = {
    zIndex: 0,
    pointerEvents: "none" as const,
    height: `${ROW_STEP}px`,
    width: "100%",
    left: 0,
    top: `${(dropRow ?? 0) * ROW_STEP}px`,
    position: "absolute" as const,
  };

  const dragCover =
    draggedItem &&
    (draggedItem.coverUrl ??
      (draggedItem as { cover_url?: string }).cover_url ??
      "");

  return (
    <div
      ref={listBoxRef}
      className="relative w-full"
      style={{ height: `${rows.length * ROW_STEP}px` }}
    >
      {draggingNow && dropRow !== null && (
        <div style={dropSlot} className="px-0 py-[2px]">
          <div
            aria-hidden="true"
            className="h-full w-full rounded-rd-md border border-dashed border-rd-accent/45 bg-rd-accent/10"
          />
        </div>
      )}

      {rows.map((item, index) => {
        const isCurrent = index === currentIndex;
        const sharedId = airItemId(item);
        const addedByName = sharedId ? addedByByItemId[sharedId] : undefined;
        const draggedHere = draggingNow && index === draggedRow;
        const removingThis = removingRow === index;
        const restoreAtRow = restoring?.index === index;
        const restoreBeginning = restoring?.phase === "start";
        const restoreUnderneath = restoring !== null && index > restoring.index;
        const isHidden = removingThis || (restoreAtRow && restoreBeginning);
        const offsetY = shiftForRow(
          index,
          animState,
          restoreBeginning,
          restoreUnderneath,
        );
        const motionStyle = transitionForRow({
          draggingNow,
          hasRestore: restoring !== null,
          restoreBeginning,
          restoreAtRow,
          restoreUnderneath,
          removingThis,
          removingRow,
        });
        const artistNames = artistLineFor(item);
        const coverHref =
          item.coverUrl ?? (item as { cover_url?: string }).cover_url ?? "";

        return (
          <div
            key={keysForRows[index]}
            className="px-0 py-[2px]"
            style={{
              zIndex: 1,
              opacity: draggedHere || isHidden ? 0 : 1,
              transition: motionStyle,
              filter: isHidden ? "blur(4px)" : undefined,
              transform: transformForRow(isHidden, offsetY),
              height: `${ROW_STEP}px`,
              width: "100%",
              left: 0,
              top: `${index * ROW_STEP}px`,
              position: "absolute",
            }}
          >
            <TrackCard
              id={item.id}
              title={item.title}
              artists={artistNames}
              artistId={item.artistId}
              artistList={item.artistList}
              explicit={item.explicit}
              durationMs={item.durationMs}
              duration={
                item.durationMs > 0 ? formatTrackLength(item.durationMs) : undefined
              }
              coverUrl={coverHref}
              subtitle={
                addedByName ? (
                  <AddedByLabel addedBy={addedByName} artists={artistNames} />
                ) : undefined
              }
              showReorderHandle
              variant="rd"
              queueRow
              active={isCurrent}
              onRemoveFromQueue={
                index <= currentIndex || removingRow !== null
                  ? undefined
                  : () => removeRow(index, item.id)
              }
              onGrabStart={
                !draggingNow && removingRow === null
                  ? (ev) => handleCardGrab(index, item, ev)
                  : undefined
              }
              className={`h-full rounded-rd-md border p-gutter-sm transition-colors duration-150 ${
                isCurrent
                  ? "border-rd-accent/45 bg-rd-surface-high"
                  : "border-transparent bg-transparent hover:bg-rd-surface-container"
              }`}
              imageShape="square"
              onPlay={() => {
                if (typeof window !== "undefined" && window.__airWasDragging)
                  return;
                void audioEngine.playTrack(
                  item,
                  queue,
                  playbackContext,
                  playbackContextCover,
                  index,
                  true,
                );
              }}
            />
          </div>
        );
      })}

      {draggingNow && draggedItem && (
        <DragPreview
          x={pointerPos.x}
          y={pointerPos.y}
          offsetX={grabOffset.x}
          offsetY={grabOffset.y}
          width={itemWidth}
        >
          <TrackCard
            id={draggedItem.id}
            title={draggedItem.title}
            artists={artistLineFor(draggedItem)}
            artistId={draggedItem.artistId}
            artistList={draggedItem.artistList}
            explicit={draggedItem.explicit}
            durationMs={draggedItem.durationMs}
            duration={
              draggedItem.durationMs > 0
                ? formatTrackLength(draggedItem.durationMs)
                : undefined
            }
            coverUrl={dragCover ?? ""}
            variant="rd"
            queueRow
            active
            className="h-full rounded-rd-md border border-rd-accent/40 bg-rd-surface-high p-gutter-sm"
            imageShape="square"
          />
        </DragPreview>
      )}
    </div>
  );
});
function GuestHeader({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle: string;
  onClose?: () => void;
}) {
  const { t } = useTr();
  const closeLabel = t("common.close");
  return (
    <div className="relative z-20 flex min-w-0 shrink-0 items-start justify-between gap-gutter-sm border-b border-rd-outline-variant px-gutter-lg pb-gutter-sm pt-gutter-lg select-none">
      <div className="flex min-w-0 items-center gap-gutter-sm">
        <span
          aria-hidden="true"
          className="h-[6px] w-[6px] shrink-0 rounded-full bg-rd-accent"
        />
        <div className="flex min-w-0 flex-col">
          <h2 className="m-0 truncate font-rd-display text-rd-headline-md text-rd-on-surface">
            {title}
          </h2>
          <span className="truncate font-rd-mono text-rd-mono-sm text-rd-on-surface-variant">
            {subtitle}
          </span>
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-[background-color,color,transform] duration-150 hover:bg-rd-surface-container hover:text-rd-on-surface active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent"
        >
          <RdIcon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

function RightDrawer({
  room,
  onClose,
}: {
  room?: RoomProps | null;
  onClose?: () => void;
}) {
  const player = useQueueState();
  const { t: tr } = useTr();
  const lowQuality = useLowQuality();
  const scrollBoxRef = useBox<HTMLDivElement>(null);

  // Shared Air: joined guests see the host's queue here instead of their own
  const airRole = useRoomStore((s) => s.role);
  const airGuest = useRoomStore((s) => s.guest);
  const removeGuestItem = useRoomStore((s) => s.guestRemove);
  const owned = useRoomStore((s) => s.host?.owned);
  const guest = airRole === "guest" && airGuest !== null ? airGuest : null;

  const addedByMap = useMem(() => addedByLookup(owned), [owned]);

  const onGuestRemove = useCb(
    (entryId: string) => {
      void removeGuestItem(entryId).then((result) => {
        if (result.ok) return;
        notify(tr("shared_air.remove_failed"), "error", {
          description: tr(airErrorKey(result.error)),
        });
      });
    },
    [removeGuestItem, tr],
  );

  const [limit, setLimit] = useS(() =>
    Math.max(
      PAGE_LIMIT,
      rowsLimitFor(player.currentIndex >= 0 ? player.currentIndex : 0),
    ),
  );
  const [scrolled, setScrolled] = useS(false);

  // rooms live in the Plus build: dev builds show a demo card carrying the real
  // profile and friends so the layout can be worked on
  const showDemoRoom = false; // Phase 1: listening rooms need the old backend; isHidden
  const account = useAuth((s) => s.user);
  const friends = useFriendsData((s) => s.friends);
  const friendsCount = useFriendsData((s) => s.friendsTotal);
  const friendsStillLoading = useFriendsData(
    (s) => s.friendsStatus === "loading" && s.friends.length === 0,
  );
  const [allowControl, setAllowControl] = useS(true);
  const [removedGuests, setRemovedGuests] = useS<ReadonlySet<string>>(
    () => new Set(),
  );
  const [controllers, setControllers] = useS<ReadonlySet<string>>(
    () => new Set(),
  );

  useEff(() => {
    if (!showDemoRoom || !account) return;
    if (useFriendsData.getState().friendsStatus !== "ready")
      void useFriendsData.getState().load();
  }, [showDemoRoom, account]);

  const roomPending = showDemoRoom && Boolean(account) && friendsStillLoading;
  let card: RoomProps | null = room ?? null;
  if (!card && showDemoRoom && account && !roomPending) {
    card = {
      allowControl,
      controllerIds: controllers,
      host: account,
      name: displayNameOf(account) ?? "Air",
      participantCount: Math.max(0, friendsCount - removedGuests.size),
      participants: friends
        .map((entry) => entry.user)
        .filter((person) => !removedGuests.has(person.id)),
      onAllowControlChange: setAllowControl,
      onCopyLink: () => {},
      onEnd: () => {},
      onInvite: () => {},
      onRemoveParticipant: (id) =>
        setRemovedGuests((prev) => new Set(prev).add(id)),
      onToggleParticipantControl: (id) =>
        setControllers((prev) => {
          const next = new Set(prev);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
    };
  }

  useEff(() => {
    if (player.currentIndex < 0) return;
    setLimit((prev) =>
      Math.max(
        prev,
        Math.min(player.queue.length, rowsLimitFor(player.currentIndex)),
      ),
    );
  }, [player.currentIndex, player.queue.length]);

  const revealTrack = useCb(() => {
    const container = scrollBoxRef.current;
    if (!container || player.currentIndex < 0 || player.queue.length === 0)
      return;
    const targetY = centerScrollTarget(container, player.currentIndex);
    setScrolled(targetY > 2);
    container.scrollTo({
      behavior: lowQuality ? "auto" : "smooth",
      top: targetY,
    });
  }, [player.currentIndex, player.queue.length, lowQuality]);

  const attachScroller = useCb((node: HTMLDivElement | null) => {
    scrollBoxRef.current = node;
    const { currentIndex, queue } = audioEngine.getSnapshot();
    if (!node || currentIndex < 0 || queue.length === 0) return;
    const targetY = centerScrollTarget(node, currentIndex);
    node.scrollTop = targetY;
    setScrolled(targetY > 2);
  }, []);

  const lastTrackRef = useBox<string | null>(player.currentTrack?.id ?? null);

  useEff(() => {
    const currentId = player.currentTrack?.id ?? null;
    if (currentId !== null && currentId !== lastTrackRef.current) {
      revealTrack();
    }
    lastTrackRef.current = currentId;
  }, [player.currentTrack?.id, revealTrack]);

  const onQueueScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    const isScrolled = target.scrollTop > 2;
    setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));
    const nearBottom =
      target.scrollHeight - target.scrollTop <= target.clientHeight * 1.5;
    if (nearBottom) {
      setLimit((prev) => Math.min(prev + PAGE_LIMIT, player.queue.length));
    }
  };

  const queue = player.queue;

  const guestText = guest
    ? guest.snapshot
      ? tr("shared_air.hosted_by", { name: guest.snapshot.host.name })
      : tr("shared_air.guest_waiting")
    : "";

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-rd-xl border border-rd-outline-variant bg-rd-surface-low select-none">
      {guest ? (
        <GuestHeader
          title={tr("shared_air.title")}
          subtitle={guestText}
          onClose={onClose}
        />
      ) : (
        <DrawerTop
          trackCount={queue.length}
          shuffle={player.shuffle}
          repeat={player.repeat}
          canClear={queue.length > 1}
          onShuffleToggle={() => audioEngine.setShuffle(!player.shuffle)}
          onRepeatCycle={() =>
            audioEngine.setRepeat(
              followingRepeat(player.repeat, fromRadio(player.playbackContext)),
            )
          }
          onClear={() => audioEngine.clearQueue()}
          onClose={onClose}
        />
      )}

      <div className="relative z-20 shrink-0 px-gutter-lg pt-gutter-md">
        <RoomBanner />
      </div>

      {(card || roomPending) && (
        <div className="relative z-20 shrink-0 px-gutter-lg pt-gutter-sm">
          {card ? <RoomPanel {...card} /> : <RoomPanelSkeleton />}
        </div>
      )}

      <div className="relative z-10 flex-1 overflow-hidden">
        {guest ? (
          <div className="absolute inset-0 overflow-y-auto px-gutter-lg pb-[124px] pt-[12px]">
            <GuestQueueList
              snapshot={guest.snapshot}
              memberId={guest.memberId}
              onRemove={onGuestRemove}
            />
          </div>
        ) : (
          <div
            ref={attachScroller}
            className="absolute inset-0 overflow-y-auto px-gutter-lg pb-[124px] pt-[12px]"
            style={scrolled ? MASK_STYLE : undefined}
            onScroll={onQueueScroll}
          >
            {queue.length > 0 ? (
              <QueueList
                addedByByItemId={addedByMap}
                scrollContainerRef={scrollBoxRef}
                playbackContextCover={player.playbackContextCover}
                playbackContext={player.playbackContext}
                currentIndex={player.currentIndex}
                queueLimit={limit}
                queue={queue}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-gutter-sm px-gutter-md text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rd-surface-container text-rd-on-surface-variant">
                  <RdIcon name="queue_music" size={22} />
                </span>
                <span className="font-rd-display text-rd-body-md text-rd-on-surface-variant">
                  {tr("player.queue_empty")}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default memoize(RightDrawer);
