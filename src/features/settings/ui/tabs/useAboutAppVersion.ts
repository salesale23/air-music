import { useState, useEffect } from "react";
import { useToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import { APP_VERSION } from "@/shared/config/version";
import { useUpdaterStore } from "@/features/updater";

const CLOCK_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
};

function clockLabel(date: Date): string {
  return date.toLocaleTimeString([], CLOCK_OPTIONS);
}

export function useAboutAppVersion() {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckedTime, setLastCheckedTime] = useState<string | null>(null);

  useEffect(() => {
    // the bundled version shows right away; the desktop shell answer only corrects it when present
    window.airElectron
      ?.getAppVersion?.()
      .then((reported) => {
        if (reported) setAppVersion(reported);
      })
      .catch(() => undefined);
  }, []);

  const announceLatest = () => {
    toast(
      t("settings.about.latest_version_toast", { version: appVersion }),
      "info",
    );
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      await useUpdaterStore.getState().checkForUpdates();
      const { status, updateInfo, openDialog } = useUpdaterStore.getState();
      if (status === "available" && updateInfo) {
        openDialog();
      } else {
        announceLatest();
      }
    } catch {
      announceLatest();
    } finally {
      setCheckingUpdate(false);
      setLastCheckedTime(clockLabel(new Date()));
    }
  };

  return {
    appVersion,
    checkingUpdate,
    lastCheckedTime,
    handleCheckUpdates,
  };
}
