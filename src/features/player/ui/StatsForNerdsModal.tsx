import {
  useEffect as useLifecycleEffect,
  useState as useNumericState,
  type ReactNode,
} from "react";
import * as glyphs from "react-icons/lu";
import { useTranslation as useTranslator } from "@/languages";
import { useIsTrackCached as useCachedTrackStatus } from "@/features/library/cached/hooks/useIsTrackCached";
import * as uiKit from "@/shared/ui";
import * as dialogModule from "@/shared/ui/Dialog";
import { cn as composeClass } from "@/shared/lib";
import * as audioOutputApi from "../engine/audioOutput";
import * as runtimeApi from "../engine/playerRuntime";

const DialogShell = dialogModule.default;
const {
  DialogActions: ActionsRow,
  DialogButton: ActionButton,
  DialogHeader: HeaderBar,
  showToast: notifyToast,
} = uiKit;
const {
  listAudioOutputDevices: fetchOutputDevices,
  SYSTEM_DEFAULT_DEVICE_ID: DEFAULT_OUTPUT_ID,
} = audioOutputApi;
const { LuCheck: CheckGlyph, LuCopy: CopyGlyph } = glyphs;
const { playerRuntime } = runtimeApi;
type PlayerNerdStats = runtimeApi.PlayerNerdStats;

const GRID_ROW_CLASS =
  "grid grid-cols-[136px_minmax(0,1fr)] items-center gap-x-[12px] py-[4px]";
const ROW_LABEL_CLASS =
  "truncate text-right text-[12px] font-[600] text-text-secondary select-none";
const ROW_BODY_CLASS =
  "min-w-0 font-mono text-[12px] leading-[17px] text-text-primary";
const PANEL_CLASS =
  "rounded-item bg-black/[0.04] px-[12px] py-[10px] dark:bg-black/45";
const WRAP_CLASS = "flex flex-col px-[20px] pb-[20px]";
const COPY_BTN_CLASS =
  "inline-flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-fill-hover text-text-secondary transition-colors hover:bg-fill-strong hover:text-text-primary";
const HEADER_CLASS = "mb-[12px]";
const ACTIONS_CLASS = "mt-[16px]";
const ID_ROW_CLASS = "flex items-center gap-[8px]";
const BUFFER_ROW_CLASS = "flex items-center gap-[10px]";
const BUFFER_TRACK_CLASS =
  "relative h-[10px] flex-1 overflow-hidden rounded-[2px] bg-black/15 dark:bg-white/10";
const BUFFER_FILL_CLASS =
  "h-full bg-accent-brand transition-[width] duration-300 ease-out";
const BUFFER_VALUE_CLASS = "w-[64px] shrink-0 text-right tabular-nums";
const ALT_ID_CLASS = "truncate select-all";
const TONE_ACCENT = "text-accent-brand-text";
const TONE_HIT = "text-emerald-600 dark:text-emerald-400";
const TONE_ACTIVE = "text-sky-600 dark:text-sky-400";
const TONE_PLAIN = "text-text-primary";
const TONE_MUTED = "text-text-tertiary";
const INLINE_BREAK_CLASS = "break-all";
const SOFT_BREAK_CLASS = "break-words";
const MUTED_BREAK_CLASS = "break-all text-text-secondary";
const TRUNCATED_CLASS = "block truncate";

type NerdsDialogProps = {
  open: boolean;
  onClose: () => void;
};

type RowProps = {
  label: string;
  children: ReactNode;
};

const clampPct = (value: number) => Math.min(100, Math.max(0, value));

const SOURCE_SHORT: Record<string, string> = {
  "youtube-tv": "yt-tv",
  youtube: "yt",
  soundcloud: "sc",
};

const bytesText = (size: number | null): string => {
  if (!size || size <= 0) return "0 B";
  const kib = size / 1024;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${kib.toFixed(1)} KB`;
  return `${(kib / 1024).toFixed(2)} MB`;
};

const expiryText = (deadline: number | null): string => {
  if (!deadline) return "n/a";
  const remainingSecs = Math.max(0, Math.round((deadline - Date.now()) / 1000));
  const hrs = Math.floor(remainingSecs / 3600);
  const mins = Math.floor((remainingSecs % 3600) / 60);
  if (hrs > 0) return `${hrs}h${mins}m`;
  return mins > 0 ? `${mins}m` : `${remainingSecs}s`;
};

/** signed semitones as shown in the stats rows and the debug dump */
const pitchText = (steps: number): string => {
  const signPrefix = steps >= 0 ? "+" : "";
  return `${signPrefix}${steps.toFixed(1)}st`;
};

const sourceChunksOf = (info: PlayerNerdStats): string[] => {
  const clientTag = info.clientName;
  switch (info.source) {
    case "youtube-tv":
      return ["youtube", clientTag ?? "TVHTML5", "tv-auth"];
    case "youtube":
      return [
        "youtube",
        clientTag ?? "innertube",
        info.youtubeSignedIn ? "tv-auth:fallback" : "anon",
      ];
    case "soundcloud":
      return ["soundcloud", "stream"];
    case "local":
      return ["local", "file"];
    default:
      return ["cache", "offline"];
  }
};

const sourceTextOf = (info: PlayerNerdStats): string => {
  if (!info.source) return "idle";
  const chunks = sourceChunksOf(info);
  if (info.standIn) chunks.push("stand-in");
  return chunks.join(" / ");
};

const codecLineOf = (info: PlayerNerdStats): string => {
  const { codec, itag, bitrate, mimeType, contentLength } = info;
  const segments: string[] = [];
  if (codec) segments.push(itag ? `${codec} (${itag})` : codec);
  if (bitrate && bitrate > 0) {
    segments.push(`${Math.round(bitrate / 1000)} kbps`);
  }
  if (mimeType) segments.push(mimeType.split(";")[0] ?? mimeType);
  if (contentLength && contentLength > 0) {
    segments.push(bytesText(contentLength));
  }
  return segments.length > 0 ? segments.join(" · ") : "—";
};

const requestedText = (stamp: number | null): string => {
  if (!stamp) return "—";
  // strip parenthesized long timezone name to keep it compact like the YouTube date row
  return new Date(stamp).toString().replace(/\s*\([^)]*\)$/, "");
};

const mysteryBlobOf = (info: PlayerNerdStats): string => {
  const shortName = SOURCE_SHORT[info.source ?? ""] ?? info.source ?? "none";
  const lenText = info.durationSec > 0 ? info.durationSec.toFixed(2) : "0.00";
  const items = [
    `rs:${info.readyState}`,
    `ns:${info.networkState}`,
    `t:${info.currentTimeSec.toFixed(2)}/${lenText}`,
    `b:${info.bufferedStartSec.toFixed(2)}-${info.bufferedEndSec.toFixed(2)}`,
    `src:${shortName}`,
    `blob:${info.isBlobUrl ? 1 : 0}`,
    `ttfb:${info.ttfbMs}ms`,
    `exp:${expiryText(info.expiresAtMs)}`,
    `rec:${info.recoveryAttempts}`,
  ];
  return items.join(" ");
};

const rateText = (rate: number, state: string) =>
  `${(rate / 1000).toFixed(1)}kHz (${state})`;

const InfoRow = ({ label, children }: RowProps) => {
  return (
    <div className={GRID_ROW_CLASS}>
      <span className={ROW_LABEL_CLASS}>{label}</span>
      <div className={ROW_BODY_CLASS}>{children}</div>
    </div>
  );
};

const NerdsStatsDialog = ({
  open: isOpen,
  onClose: dismiss,
}: NerdsDialogProps) => {
  const { t: tr } = useTranslator();
  const [info, setInfo] = useNumericState<PlayerNerdStats | null>(() =>
    isOpen ? (playerRuntime?.getNerdStats() ?? null) : null,
  );
  const [deviceText, setDeviceText] = useNumericState<string>("");
  const [copied, setCopied] = useNumericState(false);

  const trackCached = useCachedTrackStatus(info?.trackId ?? undefined);

  useLifecycleEffect(() => {
    if (!isOpen) return;
    const poll = () => {
      setInfo(playerRuntime?.getNerdStats() ?? null);
    };
    poll();
    const pollTimer = setInterval(poll, 400);
    const stopPolling = () => clearInterval(pollTimer);
    return stopPolling;
  }, [isOpen]);

  useLifecycleEffect(() => {
    if (!isOpen) return;
    let alive = true;
    void fetchOutputDevices().then((snap) => {
      if (!alive) return;
      const chosenId =
        playerRuntime?.getNerdStats().audioOutputDeviceId ?? DEFAULT_OUTPUT_ID;
      if (chosenId === DEFAULT_OUTPUT_ID) {
        const baseLabel = tr("player.stats.default_output");
        setDeviceText(
          snap.defaultDeviceLabel
            ? `${baseLabel} (${snap.defaultDeviceLabel})`
            : baseLabel,
        );
        return;
      }
      const found = snap.devices.find((device) => device.deviceId === chosenId);
      setDeviceText(found ? found.label : chosenId);
    });
    return () => {
      alive = false;
    };
  }, [isOpen, info?.audioOutputDeviceId, tr]);

  const mainId = info?.videoId || info?.trackId || "—";
  const hasAltId = Boolean(
    info?.videoId && info?.trackId && info.videoId !== info.trackId,
  );

  const sourceText = info ? sourceTextOf(info) : tr("player.stats.idle");
  const codecText = info ? codecLineOf(info) : "—";
  const blobText = info ? mysteryBlobOf(info) : "—";

  const cacheText = !info
    ? "—"
    : info.fromCache
      ? tr("player.stats.cache_hit", { bytes: bytesText(info.cacheBytes) })
      : trackCached
        ? tr("player.stats.cache_active")
        : tr("player.stats.cache_miss");

  const bufPercent = !info
    ? 0
    : info.fromCache || info.isBlobUrl
      ? 100
      : clampPct(
          (info.bufferAheadSec /
            (info.durationSec > 0 ? Math.min(info.durationSec, 120) : 60)) *
            100,
        );

  const toggleWord = (flag: boolean) =>
    flag ? tr("player.stats.on") : tr("player.stats.off");

  const dspText = info
    ? `${Math.round(info.volume * 100)}% / ${info.playbackRate.toFixed(2)}x · pitch ${
        info.isPitchLinked
          ? tr("player.stats.linked")
          : pitchText(info.pitchSemitones)
      } · eq:${toggleWord(info.isEqEnabled)} · rev:${toggleWord(info.isReverbEnabled)}`
    : "—";

  const deviceNote = info
    ? info.audioContextSampleRate
      ? rateText(info.audioContextSampleRate, info.audioContextState)
      : tr("player.stats.direct")
    : null;

  const aheadText = info ? `${info.bufferAheadSec.toFixed(2)} s` : "0.00 s";

  const copyTrackId = () => {
    if (!mainId || mainId === "—") return;
    void navigator.clipboard.writeText(mainId).then(() => {
      setCopied(true);
      notifyToast(tr("player.stats.copied_id"), "checkmark", {
        description: mainId,
      });
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const copyDebugDump = () => {
    if (!info) return;
    const trackSuffix = hasAltId ? ` (track: ${info.trackId})` : "";
    const lines = [
      `${tr("player.stats.video_id")}: ${mainId}${trackSuffix}`,
      `${tr("player.stats.source")}: ${sourceText}`,
      `${tr("player.stats.cache")}: ${cacheText}`,
      `${tr("player.stats.codecs")}: ${codecText}`,
      `${tr("player.stats.volume_dsp")}: ${Math.round(info.volume * 100)}% / ${info.playbackRate.toFixed(2)}x / pitch ${pitchText(info.pitchSemitones)} / eq:${toggleWord(info.isEqEnabled)} / rev:${toggleWord(info.isReverbEnabled)}`,
      `${tr("player.stats.audio_output")}: ${deviceText} / ${
        info.audioContextSampleRate
          ? rateText(info.audioContextSampleRate, info.audioContextState)
          : tr("player.stats.bypass")
      }`,
      `${tr("player.stats.buffer_health")}: ${info.bufferAheadSec.toFixed(2)} s`,
      `${tr("player.stats.stream_requested")}: ${requestedText(info.requestedAtMs)} (TTFB ${info.ttfbMs} ms)`,
      `${tr("player.stats.mystery_text")}: ${blobText}`,
    ];
    const dumpText = lines.join("\n");
    void navigator.clipboard.writeText(dumpText).then(() => {
      notifyToast(tr("player.stats.copied_debug"), "checkmark");
    });
  };

  return (
    <DialogShell
      open={isOpen}
      onOpenChange={(next) => (!next ? dismiss() : undefined)}
      maxWidth={560}
    >
      <div className={WRAP_CLASS}>
        <HeaderBar
          className={HEADER_CLASS}
          title={tr("player.stats_for_nerds")}
        />

        <div className={PANEL_CLASS}>
          <InfoRow label={tr("player.stats.video_id")}>
            <div className={ID_ROW_CLASS}>
              <span className={ALT_ID_CLASS}>
                {mainId}
                {hasAltId ? (
                  <span className={TONE_MUTED}> / {info?.trackId}</span>
                ) : null}
              </span>
              {mainId !== "—" ? (
                <button
                  type="button"
                  onClick={copyTrackId}
                  title={tr("player.stats.copy_id")}
                  className={composeClass(
                    COPY_BTN_CLASS,
                    copied && TONE_ACCENT,
                  )}
                >
                  {copied ? <CheckGlyph size={12} /> : <CopyGlyph size={12} />}
                </button>
              ) : null}
            </div>
          </InfoRow>

          <InfoRow label={tr("player.stats.source")}>
            <span className={INLINE_BREAK_CLASS}>{sourceText}</span>
          </InfoRow>

          <InfoRow label={tr("player.stats.cache")}>
            <span
              className={composeClass(
                info?.fromCache
                  ? TONE_HIT
                  : trackCached
                    ? TONE_ACTIVE
                    : TONE_PLAIN,
              )}
            >
              {cacheText}
            </span>
          </InfoRow>

          <InfoRow label={tr("player.stats.codecs")}>
            <span className={INLINE_BREAK_CLASS}>{codecText}</span>
          </InfoRow>

          <InfoRow label={tr("player.stats.volume_dsp")}>
            <span>{dspText}</span>
          </InfoRow>

          <InfoRow label={tr("player.stats.audio_output")}>
            <span className={TRUNCATED_CLASS} title={deviceText}>
              {deviceText}
              {deviceNote !== null ? (
                <span className={TONE_MUTED}> · {deviceNote}</span>
              ) : null}
            </span>
          </InfoRow>

          <InfoRow label={tr("player.stats.buffer_health")}>
            <div className={BUFFER_ROW_CLASS}>
              <div className={BUFFER_TRACK_CLASS}>
                <div
                  className={BUFFER_FILL_CLASS}
                  style={{ width: `${bufPercent}%` }}
                />
              </div>
              <span className={BUFFER_VALUE_CLASS}>{aheadText}</span>
            </div>
          </InfoRow>

          <InfoRow label={tr("player.stats.stream_requested")}>
            <span className={SOFT_BREAK_CLASS}>
              {requestedText(info?.requestedAtMs ?? null)}
              {info && info.ttfbMs > 0 ? (
                <span className={TONE_MUTED}> ({info.ttfbMs} ms)</span>
              ) : null}
            </span>
          </InfoRow>

          <InfoRow label={tr("player.stats.mystery_text")}>
            <span className={MUTED_BREAK_CLASS}>{blobText}</span>
          </InfoRow>
        </div>

        <ActionsRow className={ACTIONS_CLASS}>
          <ActionButton variant="secondary" onClick={copyDebugDump}>
            {tr("player.stats.copy_debug")}
          </ActionButton>
          <ActionButton variant="primary" onClick={dismiss}>
            {tr("common.close")}
          </ActionButton>
        </ActionsRow>
      </div>
    </DialogShell>
  );
};

export default NerdsStatsDialog;
