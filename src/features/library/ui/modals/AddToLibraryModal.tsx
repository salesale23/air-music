import { useCallback } from "react";
import { useToast } from "@/shared/ui";
import { useSaveExternalItem } from "../../hooks";
import { ItemPreviewCard } from "./ItemPreviewCard";
import LibraryConfirmDialog from "./LibraryConfirmDialog";
import { useTranslation } from "@/languages";
import { useModalStore } from "../../store/modalStore";

export default function AddToLibraryModal() {
  const { toast } = useToast();
  const { t } = useTranslation();

  const open = useModalStore((state) => state.addToLibraryOpen);
  const item = useModalStore((state) => state.addToLibraryItem);
  const close = useModalStore((state) => state.closeAddToLibrary);

  const saveExternal = useSaveExternalItem();

  const handleAdd = useCallback(() => {
    if (!item) return;

    // the snapshot is all the library tile shows (useExternalItems reads it
    // back); the server takes texts and cover urls of up to 500 characters
    const text = (value: string | undefined) =>
      value?.trim().slice(0, 500) || undefined;
    const cover =
      item.coverUrl && item.coverUrl.length <= 500
        ? { url: item.coverUrl }
        : undefined;
    const name = text(item.title) ?? item.id;
    const author = text(item.subtitle);
    const input =
      item.type === "artist"
        ? {
            type: item.type,
            id: item.id,
            snapshot: { name, ...(cover ? { cover } : {}) },
          }
        : {
            type: item.type,
            id: item.id,
            snapshot: {
              title: name,
              ...(author ? { author } : {}),
              ...(cover ? { cover } : {}),
              ...(item.totalTracks ? { trackCount: item.totalTracks } : {}),
            },
          };

    saveExternal.mutate(input, {
      onSuccess: () => {
        toast(t("common.added_to_library_success"), "checkmark", {
          description: item.title || undefined,
        });
        close();
      },
      onError: () => toast(t("common.failed_to_add_library"), "error"),
    });
  }, [item, toast, saveExternal, t, close]);

  return (
    <LibraryConfirmDialog
      open={open}
      onClose={close}
      title={t("common.add_to_library")}
      description={
        t("common.add_to_library_desc") || t("common.add_to_library")
      }
      pending={saveExternal.isPending}
      confirmVariant="primary"
      pendingLabel={t("common.adding")}
      onConfirm={handleAdd}
    >
      {/* Target item preview */}
      {item && (
        <ItemPreviewCard
          title={item.title}
          subtitle={item.type}
          coverUrl={item.coverUrl}
          round={item.type === "artist"}
        />
      )}
    </LibraryConfirmDialog>
  );
}
