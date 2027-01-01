import {
  useEffect as useEff,
  useState as useS,
  type HTMLAttributes as HtmlAttrs,
} from "react";
import { HeadphoneLine as HeadphoneIcon } from "@mingcute/react";
import { playerEngine as engine } from "@/features/player";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { formatArtists as joinArtists } from "@/shared/api/track";
import { ScrollableText as ScrollingText, Tooltip as Hint } from "@/shared/ui";
import {
  useProfilePresence as useLivePresence,
  type PresenceTrack as LiveTrack,
} from "../../hooks/useProfilePresence";
import type { ProfileCard as CardIdentity } from "../../model/types";
import {
  MODULE_TEXT_STACK_CLASS as TEXT_STACK,
  ModuleCard as CardShell,
  TrackCover as Artwork,
} from "./ModuleCard";
import { useProfileOwner as useOwner } from "./profileOwner";
import { formatClock as clockText } from "../../lib/formatClock";

const NO_PERSON: CardIdentity = {
  displayName: "",
  username: "",
  avatarUrl: null,
};
const TICK_INTERVAL = 1000;
/** spot for the corner label over the title; both words stack in one grid cell */
const STATE_LABEL_WRAP =
  "grid shrink-0 justify-items-end text-caption font-[500] text-text-tertiary";
const STATE_LABEL_WORD =
  "col-start-1 row-start-1 transition-opacity duration-300 ease-out";
const TIMELINE_CLASS =
  "mt-2 flex items-center gap-2 text-caption font-[500] text-text-tertiary tabular-nums";
const QUIET_ROW =
  "relative z-10 flex min-w-0 items-center gap-2 text-text-tertiary";
const QUIET_TEXT = "truncate text-label font-[500]";
const TRACK_ROW = "relative z-10 flex min-w-0 items-center gap-3";
const TITLE_ROW = "flex min-w-0 items-baseline gap-2";
const TITLE_TEXT = "min-w-0 flex-1 text-title font-[600] text-text-primary";
const ARTIST_TEXT = "truncate text-body font-[500] text-text-secondary";
const TIME_LEFT = "w-9 shrink-0";
const TIME_RIGHT = "w-9 shrink-0 text-right";
const BAR_TRACK =
  "h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-strong";
const BAR_FILL = "h-full rounded-full bg-text-primary/80";
const COVER_ART =
  "size-16 rounded-control transition-opacity duration-300 ease-out";

type PressProps = Pick<
  HtmlAttrs<HTMLElement>,
  "tabIndex" | "onClick" | "role" | "onKeyDown"
>;

/** click and key handlers for a card that can be joined; empty for a quiet card */
function pressProps(join: () => void, joinable: boolean): PressProps {
  if (!joinable) return {};
  return {
    role: "button",
    tabIndex: 0,
    onClick: join,
    onKeyDown: (ev) => {
      const { key } = ev;
      if (key !== "Enter" && key !== " ") return;
      ev.preventDefault();
      join();
    },
  };
}

/** current clock reading, refreshed each second while active so progress advances itself */
function useNowTick(active: boolean): number {
  const [now, setNow] = useS(() => Date.now());
  useEff(() => {
    if (!active) return;
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = setInterval(refresh, TICK_INTERVAL);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** text shown when idle: still connecting, online but silent, or offline */
function presencePhase(known: boolean, online: boolean): string {
  return !known ? "connecting" : online ? "idle" : "offline";
}

/**
 * starts the other person's track locally at their live position; nothing is followed
 * afterward (their next track, pause or seek stays theirs).
 */
async function playAlong(track: LiveTrack, playing: boolean) {
  const { playable } = track;
  if (!playable) return;
  // their live position at seek time, accounting for how long loading took
  const livePosition = () => {
    const lag = playing ? Date.now() - track.at : 0;
    const current = track.positionMs + lag;
    return track.durationMs ? Math.min(track.durationMs, current) : current;
  };
  await engine.playTrack(playable, [playable], null);
  engine.seek(livePosition());
}

/** corner label for the title row: module name while playing, "paused" otherwise, cross-faded */
function PlayStateLabel({ playing }: { playing: boolean }) {
  const { t: tr } = useTr();
  const words = [
    { key: "profile.now_playing_title", shown: playing },
    { key: "now_playing.paused", shown: !playing },
  ] as const;

  return (
    <span className={STATE_LABEL_WRAP}>
      {words.map(({ key, shown }) => (
        <span
          key={key}
          aria-hidden={!shown}
          className={cx(STATE_LABEL_WORD, shown ? "opacity-100" : "opacity-0")}
        >
          {tr(key)}
        </span>
      ))}
    </span>
  );
}

function TimelineBar({
  position,
  duration,
  ratio,
}: {
  position: number;
  duration: number;
  ratio: number;
}) {
  return (
    <div className={TIMELINE_CLASS}>
      <span className={TIME_LEFT}>{clockText(position)}</span>
      <div className={BAR_TRACK}>
        <div className={BAR_FILL} style={{ width: `${ratio * 100}%` }} />
      </div>
      <span className={TIME_RIGHT}>{clockText(duration)}</span>
    </div>
  );
}

function QuietLine({ known, online }: { known: boolean; online: boolean }) {
  const { t: tr } = useTr();

  return (
    <div className={QUIET_ROW}>
      <HeadphoneIcon
        size={16}
        className={cx("shrink-0", !known && "animate-pulse")}
      />
      <span className={QUIET_TEXT}>
        {tr(`profile.now_playing_${presencePhase(known, online)}`)}
      </span>
    </div>
  );
}

/**
 * The now playing module: a card like the others, filled live. A visitor's card comes from the
 * realtime socket, which lets them watch only while the server shows this module to them (the
 * same rules as every module); the owner's own card reads the local player.
 */
export function NowPlayingModule({
  hideWhenIdle = false,
}: {
  hideWhenIdle?: boolean;
}) {
  const { t: tr } = useTr();
  const owner = useOwner();
  const { track, playing, online, known } = useLivePresence(owner ?? NO_PERSON);
  const now = useNowTick(Boolean(track) && playing);
  // no track: hide the whole card, and flag the slot so its column row collapses
  if (!track && hideWhenIdle) return <div data-module-empty hidden />;

  const elapsed = track && playing ? Math.max(0, now - track.at) : 0;
  const duration = track?.durationMs ?? null;
  const position = track
    ? Math.min(duration ?? Number.POSITIVE_INFINITY, track.positionMs + elapsed)
    : 0;
  const ratio =
    duration && duration > 0 ? Math.min(1, position / duration) : null;
  // another person's card can be clicked to play their track locally
  const joinable = track?.playable ? track : null;
  const join = () => {
    if (joinable) void playAlong(joinable, playing);
  };

  const card = (
    <CardShell
      data-testid="now-playing-module"
      // the card has no heading; its aria-label names it for assistive tech
      aria-label={tr("profile.now_playing_title")}
      {...pressProps(join, joinable !== null)}
      className={cx(joinable && "cursor-pointer")}
    >
      {track ? (
        <div className={TRACK_ROW}>
          <Artwork
            src={track.coverUrl}
            className={cx(COVER_ART, !playing && "opacity-60")}
          />
          <div className={TEXT_STACK}>
            <div className={TITLE_ROW}>
              <ScrollingText text={track.title} className={TITLE_TEXT} />
              {/* quiet corner label rather than a heading: names the card and its play state.
                  Both words occupy one grid cell and cross-fade; the cell is as wide as the
                  longer word, so the title row never shifts */}
              <PlayStateLabel playing={playing} />
            </div>
            <span className={ARTIST_TEXT}>{joinArtists(track.artists)}</span>
            {ratio !== null && duration ? (
              <TimelineBar
                position={position}
                duration={duration}
                ratio={ratio}
              />
            ) : null}
          </div>
        </div>
      ) : (
        // empty state: a single muted line instead of artwork competing with other cards
        <QuietLine known={known} online={online} />
      )}
    </CardShell>
  );

  if (!joinable) return card;
  return (
    <Hint
      content={tr("profile.listen_along")}
      side="top"
      wrapperClassName="!flex w-full flex-col !items-stretch"
    >
      {card}
    </Hint>
  );
}
