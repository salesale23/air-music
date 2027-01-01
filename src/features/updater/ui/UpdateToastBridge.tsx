import * as react from "react";
import { useToast as useDeck } from "@/shared/ui";
import { useTranslation as translate } from "@/languages";
import { useUpdaterStore as useUpdater } from "../store/updaterStore";

const { useEffect } = react;

function toMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

const UpdateToastBridge = () => {
  const { toast: show, dismiss: drop } = useDeck();
  const { t: tr } = translate();

  const phase = useUpdater((s) => s.status);
  const info = useUpdater((s) => s.updateInfo);
  const progress = useUpdater((s) => s.downloadProgress);
  const failure = useUpdater((s) => s.error);
  const installUpdate = useUpdater((s) => s.installUpdate);
  const clearState = useUpdater((s) => s.reset);
  const startListeners = useUpdater((s) => s.initUpdaterListeners);

  // wire the updater ipc listeners exposed by the electron main process
  useEffect(() => {
    const teardown = startListeners();
    return teardown;
  }, [startListeners]);

  useEffect(() => {
    const CARD_TOAST_ID = "app-update-card";

    if (phase === "downloading") {
      const tag = info?.version ? `v${info.version}` : "";
      let detail = tag;
      if (progress && progress.total > 0) {
        const doneMb = toMegabytes(progress.transferred);
        const sizeMb = toMegabytes(progress.total);
        detail = `${tag ? `${tag} · ` : ""}${progress.percent}% (${doneMb} / ${sizeMb} MB)`;
      }

      show(tr("updater.downloading_title"), "loader", {
        id: CARD_TOAST_ID,
        description: detail,
        duration: 999999,
        onDismiss: clearState,
      });
      return;
    }

    if (phase === "downloaded") {
      show(tr("updater.downloaded_title"), "checkmark", {
        id: CARD_TOAST_ID,
        description: tr("updater.downloaded_desc", {
          version: info?.version || "",
        }),
        duration: 999999,
        action: {
          label: tr("updater.install_button"),
          onClick: () => {
            void installUpdate();
          },
        },
        onDismiss: clearState,
      });
      return;
    }

    if (phase === "error" && failure) {
      show(tr("updater.error_title"), "error", {
        id: CARD_TOAST_ID,
        description: failure,
        duration: 6000,
        onDismiss: clearState,
      });
      return;
    }

    if (phase === "idle" || phase === "checking" || phase === "available") {
      drop(CARD_TOAST_ID);
    }
  }, [
    phase,
    info,
    progress,
    failure,
    show,
    drop,
    tr,
    installUpdate,
    clearState,
  ]);

  return null;
};

export default UpdateToastBridge;
