import { useCallback } from "react";
import { useTranslation } from "@/languages";
import { showToast } from "@/shared/ui";
import type { LocalImportResult } from "@/shared/media/local";
import { useLocalLibraryStore } from "../store/localLibraryStore";

type Translate = ReturnType<typeof useTranslation>["t"];

// Translation keys and toast kinds for the local import flow.
const KEYS = {
  imported: "library.local.imported",
  skippedDuplicates: "library.local.skipped_duplicates",
  alreadyAdded: "library.local.already_added",
  importFailed: "library.local.import_failed",
} as const;

const TOAST_IMPORTED = "checkmark";
const TOAST_INFO = "info";
const TOAST_ERROR = "error";
const MAX_FAILED_NAMES = 3;
const FAILED_SEPARATOR = ", ";

function announce(result: LocalImportResult | null, t: Translate) {
  if (!result) return;
  const { added, duplicates, failed } = result;
  const addedCount = added.length;
  const failedCount = failed.length;

  if (addedCount > 0) {
    let description: string | undefined;
    if (duplicates > 0) {
      description = t(KEYS.skippedDuplicates, { count: duplicates });
    } else if (addedCount === 1) {
      description = added[0].title;
    }
    showToast(t(KEYS.imported, { count: addedCount }), TOAST_IMPORTED, {
      description,
    });
  } else if (duplicates > 0 && failedCount === 0) {
    showToast(t(KEYS.alreadyAdded), TOAST_INFO);
  }

  if (failedCount > 0) {
    showToast(t(KEYS.importFailed, { count: failedCount }), TOAST_ERROR, {
      description: failed.slice(0, MAX_FAILED_NAMES).join(FAILED_SEPARATOR),
    });
  }
}

export function useLocalImport() {
  const { t } = useTranslation();
  const importPaths = useLocalLibraryStore((state) => state.importPaths);
  const pickFiles = useLocalLibraryStore((state) => state.pickFiles);
  const importing = useLocalLibraryStore((state) => state.importing);

  const importFiles = useCallback(
    async (files: File[]) => {
      const bridge = window.airElectron;
      if (!bridge) return;
      const paths = files
        .map((file) => bridge.pathForFile(file))
        .filter(Boolean);
      const result = await importPaths(paths);
      announce(result, t);
    },
    [importPaths, t],
  );

  const chooseFiles = useCallback(async () => {
    const result = await pickFiles();
    announce(result, t);
  }, [pickFiles, t]);

  return { importFiles, chooseFiles, importing };
}
