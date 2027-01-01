import * as react from "react";
import { cn as cx } from "@/shared/lib";
import {
  humanCheckOrigin as checkOrigin,
  humanCheckPageUrl as checkPageUrl,
  type HumanCheckAction as CheckAction,
} from "@/shared/api";
import {
  interpretCheckMessage,
  useHumanCheckStore as useCheckStore,
  type HumanCheckPhase as CheckPhase,
} from "../store/humanCheckStore";
import { useTranslation as translate } from "@/languages";

const { useEffect, useRef } = react;

export type CheckFrameProps = {
  action: CheckAction;
  attempt: number;
};

const FRAME_BOX = "relative mx-auto h-[88px] w-[320px] shrink-0";
const SKELETON_BAR =
  "absolute inset-x-[10px] top-[11px] h-[65px] animate-pulse rounded-[10px] bg-fill-hover transition-opacity duration-300";
const SKELETON_HIDDEN = "opacity-0";
const FRAME_BASE =
  "absolute inset-0 size-full border-0 bg-transparent opacity-0 transition-opacity duration-300 ease-out [color-scheme:dark]";
const FRAME_VISIBLE = "opacity-100";

const CheckFrame = ({ action, attempt }: CheckFrameProps) => {
  const { t: tr } = translate();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const phase = useCheckStore((s) => s.phase);
  const setPhase = useCheckStore((s) => s.setPhase);
  const solve = useCheckStore((s) => s.solve);
  const loaded = phase !== "loading";

  useEffect(() => {
    const expectedOrigin = checkOrigin();

    const handleMessage = (event: MessageEvent<unknown>) => {
      // Trust only the frame this dialog rendered, and only from the API origin.
      if (event.origin !== expectedOrigin) return;
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;

      const outcome = interpretCheckMessage(event.data, action);
      if (!outcome) return;
      if (outcome.kind === "solve") solve(outcome.token);
      else setPhase(outcome.phase as CheckPhase);
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [action, setPhase, solve]);

  const revealWhenReady = () => {
    if (useCheckStore.getState().phase === "loading") setPhase("ready");
  };

  return (
    <div className={FRAME_BOX}>
      <div className={cx(SKELETON_BAR, loaded && SKELETON_HIDDEN)} />
      <iframe
        key={attempt}
        ref={iframeRef}
        src={checkPageUrl(action)}
        title={tr("common.turnstile")}
        scrolling="no"
        onLoad={revealWhenReady}
        className={cx(FRAME_BASE, loaded && FRAME_VISIBLE)}
      />
    </div>
  );
};

export default CheckFrame;
