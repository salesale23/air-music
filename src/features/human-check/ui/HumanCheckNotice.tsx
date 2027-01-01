import * as react from "react";
import { useTranslation as translate } from "@/languages";
import {
  TopNotice as NoticeShell,
  TopNoticeButton as NoticeAction,
} from "@/shared/ui";
import {
  useHumanCheckStore as useCheckStore,
  type HumanCheckPhase as CheckPhase,
} from "../store/humanCheckStore";
import FrameBody from "./CheckFrame";
import BadgeMark from "./ShieldBadge";

const { useEffect } = react;

const TEXT_BY_PHASE: Record<CheckPhase, string> = {
  loading: "human_check.description",
  ready: "human_check.description",
  expired: "human_check.expired",
  error: "human_check.failed",
};

const ROW_CLASS = "flex items-start gap-[14px]";
const COLUMN_CLASS = "flex min-w-0 flex-col";
const TITLE_CLASS =
  "text-[16px] font-[600] leading-[1.25] tracking-[-0.01em] text-text-primary";
const BODY_CLASS = "mt-[5px] text-body leading-[1.4] text-text-secondary";
const ACTIONS_CLASS = "mt-[10px] flex gap-[8px]";

/** closes the notice when Escape is pressed while a check is up */
function useEscapeCancel(enabled: boolean, onCancel: () => void): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [enabled, onCancel]);
}

const HumanCheckNotice = () => {
  const { t: tr } = translate();
  const pending = useCheckStore((s) => s.request);
  const stage = useCheckStore((s) => s.phase);
  const attemptNo = useCheckStore((s) => s.attempt);
  const retryCheck = useCheckStore((s) => s.retry);
  const cancelCheck = useCheckStore((s) => s.cancel);
  const hasFailed = stage === "error";

  useEscapeCancel(Boolean(pending), cancelCheck);

  if (typeof globalThis.document === "undefined") return null;

  const message = tr(TEXT_BY_PHASE[stage]);
  const closeLabel =
    pending?.mode === "optional"
      ? tr("human_check.skip")
      : tr("human_check.cancel");

  return (
    <NoticeShell
      open={Boolean(pending)}
      className="w-[356px] max-w-[calc(100vw-24px)] flex-col"
    >
      {pending ? (
        <>
          <div className={ROW_CLASS}>
            <BadgeMark />
            <div className={COLUMN_CLASS}>
              <h2 className={TITLE_CLASS}>{tr("human_check.title")}</h2>
              <p className={BODY_CLASS}>{message}</p>
            </div>
          </div>
          <div className="mt-[12px]">
            <FrameBody action={pending.action} attempt={attemptNo} />
          </div>
          <div className={ACTIONS_CLASS}>
            <NoticeAction
              kind="primary"
              className="flex-1"
              disabled={!hasFailed}
              onClick={hasFailed ? retryCheck : undefined}
            >
              {hasFailed ? tr("human_check.retry") : tr("human_check.waiting")}
            </NoticeAction>
            <NoticeAction
              kind="secondary"
              className="flex-1"
              onClick={cancelCheck}
            >
              {closeLabel}
            </NoticeAction>
          </div>
        </>
      ) : null}
    </NoticeShell>
  );
};

export default HumanCheckNotice;
