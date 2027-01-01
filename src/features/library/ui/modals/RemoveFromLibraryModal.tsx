import { Suspense, useCallback } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useToast } from "@/shared/ui";
import { useRemoveExternalItem } from "../../hooks";
import { ItemPreviewCard } from "./ItemPreviewCard";
import LibraryConfirmDialog from "./LibraryConfirmDialog";
import { useTranslation } from "@/languages";
import { useModalStore } from "../../store/modalStore";

function RemoveFromLibraryModalContent() {
  const { toast } = useToast();
  const { t } = useTranslation();

  const open = useModalStore((state) => state.removeFromLibraryOpen);
  const detail = useModalStore((state) => state.removeFromLibraryDetail);
  const close = useModalStore((state) => state.closeRemoveFromLibrary);

  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();

  const removeExternal = useRemoveExternalItem();

  const handleRemove = useCallback(() => {
    if (!detail) return;

    const targetType = detail.type;
    const targetId = detail.id;

    close();

    if (
      pathname === `/library/${targetType}` &&
      searchParams.get("id") === targetId
    ) {
      navigate("/library");
    } else if (
      targetType === "playlist" &&
      pathname === "/library/playlist" &&
      searchParams.get("id") === targetId
    ) {
      navigate("/library");
    }

    removeExternal.mutate(
      { type: targetType, id: targetId, isOwned: detail.isOwned },
      {
        onSuccess: () =>
          toast(t("common.removed_from_library_success"), "info", {
            description: detail.title || undefined,
          }),
        onError: () => toast(t("common.failed_to_remove_library"), "error"),
      },
    );
  }, [
    detail,
    pathname,
    searchParams,
    navigate,
    removeExternal,
    toast,
    t,
    close,
  ]);

  return (
    <LibraryConfirmDialog
      open={open}
      onClose={close}
      title={t("common.are_you_sure")}
      description={
        detail?.isOwned && detail?.type === "playlist"
          ? t("common.delete_playlist_desc")
          : t("common.remove_from_library_desc")
      }
      pending={removeExternal.isPending}
      confirmVariant="danger"
      pendingLabel={t("common.removing")}
      onConfirm={handleRemove}
    >
      {/* Target item preview */}
      {detail && (
        <ItemPreviewCard
          title={detail.title}
          subtitle={detail.subtitle || detail.type}
          coverUrl={detail.coverUrl}
          round={detail.type === "artist"}
        />
      )}
    </LibraryConfirmDialog>
  );
}

export default function RemoveFromLibraryModal() {
  return (
    <Suspense fallback={null}>
      <RemoveFromLibraryModalContent />
    </Suspense>
  );
}
