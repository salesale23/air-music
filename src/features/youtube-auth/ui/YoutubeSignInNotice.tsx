import { useTranslation as translate } from "@/languages";
import {
  TopNotice as NoticeShell,
  TopNoticeButton as NoticeAction,
} from "@/shared/ui";
import { useYoutubeSignInStore as useSignInStore } from "../store/youtubeSignInStore";
import { useYoutubeSignInPrompt as useSignInPrompt } from "../hooks/useYoutubeSignInPrompt";
import CodePanel from "./ActivationPanel";
import TrackTag from "./TrackBadge";
import PatternBackdrop from "./LogoPattern";

const NOTICE_CLASS =
  "w-[600px] max-w-[calc(100vw-24px)] items-stretch gap-[20px] overflow-hidden";
const BODY_COLUMN = "relative flex min-w-0 flex-1 flex-col";
const HEADING =
  "mt-[14px] text-heading font-[600] leading-[1.25] tracking-[-0.01em] text-text-primary";
const SUBTITLE = "mt-[8px] text-label leading-[1.45] text-text-secondary";
const ALERT_TEXT = "mt-[8px] text-label leading-[1.45] text-red-400";
const ACTIONS_ROW = "mt-[16px] flex flex-wrap gap-[8px]";
const SHRINK_ZERO = "shrink-0";

/**
 * The floating "connect YouTube" prompt: shows the code and QR while the device flow runs,
 * the error and a retry button when it failed, and leaves through Dismiss.
 */
const YoutubeSignInNotice = () => {
  useSignInPrompt();
  const { t: tr } = translate();
  const open = useSignInStore((s) => s.open);
  const phase = useSignInStore((s) => s.phase);
  const code = useSignInStore((s) => s.code);
  const dismiss = useSignInStore((s) => s.dismiss);
  const errorMessage = useSignInStore((s) => s.error);
  const retryFlow = useSignInStore((s) => s.retry);

  const hasFailed = phase === "error";
  const alert = hasFailed && errorMessage ? errorMessage : null;

  return (
    <NoticeShell open={open} className={NOTICE_CLASS}>
      <PatternBackdrop />
      <div className={BODY_COLUMN}>
        <TrackTag />
        <h2 className={HEADING}>{tr("youtube_auth.title")}</h2>
        <p className={SUBTITLE}>{tr("youtube_auth.description")}</p>
        {alert ? (
          <p className={ALERT_TEXT} role="alert">
            {alert}
          </p>
        ) : null}
        <div className={ACTIONS_ROW}>
          <NoticeAction
            kind="primary"
            className={SHRINK_ZERO}
            disabled={!hasFailed}
            onClick={hasFailed ? retryFlow : undefined}
          >
            {hasFailed ? tr("youtube_auth.retry") : tr("youtube_auth.waiting")}
          </NoticeAction>
          <NoticeAction
            kind="secondary"
            className={SHRINK_ZERO}
            onClick={dismiss}
          >
            {tr("youtube_auth.not_now")}
          </NoticeAction>
        </div>
      </div>
      <CodePanel code={code} />
    </NoticeShell>
  );
};

export default YoutubeSignInNotice;
