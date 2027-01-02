import ModalShell from "@/shared/ui/Dialog";
import {
  DIALOG_BODY_16_CLASS as MODAL_BODY_CLASS,
  DialogActions as ModalActions,
  DialogButton as ModalButton,
  DialogHeader as ModalHeader,
} from "@/shared/ui";
import { LinkLine as LinkIcon } from "@mingcute/react";
import { useTranslation as translate } from "@/languages";
import { openExternalUrl } from "@/shared/lib/openExternal";
import { useUpdaterStore as useUpdater } from "../store/updaterStore";

const LINK_CLASS =
  "inline-flex items-center gap-[3px] text-[#2383e2] hover:bg-[#2383e2]/10 dark:hover:bg-[#2383e2]/15 px-[5px] py-[1px] -mx-[3px] rounded-control font-[500] cursor-pointer align-baseline select-none transition-colors";
const ICON_CLASS = "inline shrink-0 opacity-80";
const LINK_REL = "noopener noreferrer";

function prefixedVersion(version: string): string {
  return version.startsWith("v") ? version : `v${version}`;
}

const UpdateModal = () => {
  const { t: tr } = translate();
  const dialogOpen = useUpdater((s) => s.isDialogOpen);
  const info = useUpdater((s) => s.updateInfo);
  const dismissUpdate = useUpdater((s) => s.skipUpdate);
  const beginDownload = useUpdater((s) => s.startDownload);

  if (!info) return null;

  const tag = prefixedVersion(info.version);
  const releaseUrl = `https://github.com/salesale23/air-music/releases/tag/${tag}`;

  return (
    <ModalShell
      open={dialogOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) dismissUpdate();
      }}
      maxWidth={360}
    >
      <div className={MODAL_BODY_CLASS}>
        <ModalHeader
          title={tr("updater.modal_title")}
          description={
            <>
              {tr("updater.modal_desc", { version: info.version }) ||
                `A new version of Air (v${info.version}) is ready.`}{" "}
              <a
                href={releaseUrl}
                target="_blank"
                rel={LINK_REL}
                onClick={(ev) => {
                  ev.preventDefault();
                  openExternalUrl(releaseUrl);
                }}
                className={LINK_CLASS}
              >
                <span>{tr("updater.view_changelog")}</span>
                <LinkIcon size={12} className={ICON_CLASS} />
              </a>
            </>
          }
        />

        <ModalActions>
          <ModalButton onClick={dismissUpdate}>
            {tr("updater.skip_button")}
          </ModalButton>
          <ModalButton variant="primary" onClick={() => void beginDownload()}>
            {tr("updater.update_button")}
          </ModalButton>
        </ModalActions>
      </div>
    </ModalShell>
  );
};

export default UpdateModal;
