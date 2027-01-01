import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import { userDisplayName } from "@/entities/user";
import {
  DIALOG_BODY_14_CLASS,
  DIALOG_BUTTON_CLASS,
  DIALOG_ERROR_CLASS,
  DIALOG_PRIMARY_BUTTON_CLASS,
  DialogActions,
  DialogButton,
  DialogHeader,
  TextInput,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import { sharedAirJoinErrorKey } from "../lib/sharedAirMessages";
import { useSharedAirStore } from "../store/sharedAirStore";

export type SharedAirDialogMode = "host" | "join";

interface SharedAirDialogProps {
  mode: SharedAirDialogMode | null;
  onClose: () => void;
}

const CODE_INPUT_MAX = 40;

/**
 * The two Shared Air forms: hosting (just a name) and joining (invite code + name).
 * The name starts as the account's display name so most people only press one button.
 */
export default function SharedAirDialog({
  mode,
  onClose,
}: SharedAirDialogProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const hostStart = useSharedAirStore((state) => state.hostStart);
  const guestJoin = useSharedAirStore((state) => state.guestJoin);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setName(userDisplayName(user) ?? "");
    setCode("");
    setError(null);
    setBusy(false);
  }, [mode, user]);

  const isHost = mode === "host";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!mode || busy) return;
    setBusy(true);
    setError(null);
    const avatarUrl = user?.avatarUrl ?? null;
    const trimmedName = name.trim();
    const result = isHost
      ? await hostStart({ name: trimmedName, avatarUrl })
      : await guestJoin({ code: code.trim(), name: trimmedName, avatarUrl });
    setBusy(false);
    if (result.ok) {
      onClose();
      return;
    }
    setError(t(sharedAirJoinErrorKey(result.error)));
  };

  return (
    <Dialog
      open={mode !== null}
      onOpenChange={(next) => (next || busy ? undefined : onClose())}
      maxWidth={400}
      zIndex={260}
    >
      <form className={`${DIALOG_BODY_14_CLASS} pt-[20px]`} onSubmit={submit}>
        <DialogHeader
          title={t(isHost ? "shared_air.host_title" : "shared_air.join_title")}
          description={t(
            isHost
              ? "shared_air.host_description"
              : "shared_air.join_description",
          )}
        />

        {!isHost ? (
          <label className="flex flex-col gap-[6px]">
            <span className="text-caption font-[500] text-text-secondary">
              {t("shared_air.code_label")}
            </span>
            <TextInput
              size="sm"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={CODE_INPUT_MAX}
              placeholder={t("shared_air.code_placeholder")}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                if (error) setError(null);
              }}
              className="font-mono tracking-[0.04em]"
            />
          </label>
        ) : null}

        <label className="flex flex-col gap-[6px]">
          <span className="text-caption font-[500] text-text-secondary">
            {t("shared_air.name_label")}
          </span>
          <TextInput
            size="sm"
            autoFocus={isHost}
            autoComplete="off"
            maxLength={48}
            placeholder={t("shared_air.name_placeholder")}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
          />
        </label>

        <p role="alert" className={DIALOG_ERROR_CLASS}>
          {error}
        </p>

        <DialogActions className="!flex-nowrap">
          <DialogButton
            type="button"
            className={DIALOG_BUTTON_CLASS}
            disabled={busy}
            onClick={onClose}
          >
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="submit"
            variant="primary"
            loading={busy}
            className={DIALOG_PRIMARY_BUTTON_CLASS}
          >
            {busy
              ? t(isHost ? "shared_air.starting" : "shared_air.joining")
              : t(
                  isHost ? "shared_air.start_action" : "shared_air.join_action",
                )}
          </DialogButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
