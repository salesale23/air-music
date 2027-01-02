import type { TvDeviceCode as DeviceCode } from "@/shared/youtube";
import { useTranslation as translate } from "@/languages";
import { openExternalUrl } from "@/shared/lib/openExternal";
import CodeBlock from "./ActivationCode";
import QrPanel from "./QrTile";

const ACTIVATE_PAGE = "https://yt.be/activate";
const SHORT_LINK = "yt.be/activate";
const COLUMN_CLASS = "relative w-[160px] shrink-0 self-stretch";
const INNER_CLASS =
  "absolute inset-0 flex flex-col items-center justify-center";
const LINK_GROUP = "mt-[14px] flex flex-col items-center gap-[7px]";
const HINT_CLASS = "text-caption leading-none text-text-tertiary";
const LINK_CLASS =
  "text-body font-[500] leading-none text-text-primary underline decoration-text-tertiary underline-offset-[3px] hover:decoration-text-primary";
const CODE_ROW = "mt-[14px] w-full";

type ActivationPanelModel = {
  code: DeviceCode | null;
};

export type ActivationPanelProps = ActivationPanelModel;

const openActivationPage = (): void => {
  openExternalUrl(ACTIVATE_PAGE);
};

/** the right-hand column of the notice: QR code, the short link, and the typed code */
const ActivationPanel = ({ code }: ActivationPanelProps) => {
  const { t: tr } = translate();
  const qrValue = code?.activationUrl ?? null;
  const userCode = code?.userCode ?? null;

  const followLink = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    openActivationPage();
  };

  return (
    <div className={COLUMN_CLASS}>
      <div className={INNER_CLASS}>
        <QrPanel value={qrValue} />
        <div className={LINK_GROUP}>
          <span className={HINT_CLASS}>{tr("youtube_auth.or_enter_code")}</span>
          <a href={ACTIVATE_PAGE} onClick={followLink} className={LINK_CLASS}>
            {SHORT_LINK}
          </a>
        </div>
        <div className={CODE_ROW}>
          <CodeBlock code={userCode} />
        </div>
      </div>
    </div>
  );
};

export default ActivationPanel;
