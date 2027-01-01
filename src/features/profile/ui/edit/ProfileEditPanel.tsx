import type { FormEvent as FormEvt, ReactNode as ChildNode } from "react";
import {
  CameraLine as CameraIcon,
  Delete2Line as DeleteIcon,
  CheckCircleFill as CheckBadge,
  DiscordLine as DiscordIcon,
} from "@mingcute/react";
import type { ProfileDiscord as DiscordLink } from "@/shared/api";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import { useTranslation as useTr } from "@/languages";
import { cn as joinClass } from "@/shared/lib";
import {
  CARD_SUBTITLE_CLASS as SUBTITLE_CLASS,
  ROW_TITLE_CLASS as TITLE_CLASS,
  UserAvatar as Avatar,
} from "@/shared/ui";
import type { UsernameStatus as NameState } from "@/features/auth";
import {
  BIO_MAX as BIO_LIMIT,
  DISPLAY_NAME_MAX as NAME_LIMIT,
  type ProfileDraft as Draft,
  type ProfileDraftError as DraftError,
} from "../../model/profileDraft";
import {
  MODULE_SURFACE as CARD_SURFACE,
  ModuleCard as Card,
} from "../modules/ModuleCard";
import { Press as Tap } from "./Press";

export const EDIT_PANEL_WIDTH = 360;

const CHIP_CLASS = "h-7 rounded-control px-2.5 text-body";
const ICON_CHIP_CLASS = "size-7 rounded-control";
const SPRING_ANIM = { type: "spring", stiffness: 320, damping: 26 } as const;

/** a field plate shaped like the social links on the profile; focus only deepens the fill */
const FIELD_PLATE =
  "flex min-w-0 cursor-text rounded-item bg-fill transition-colors duration-150 hover:bg-fill-hover focus-within:bg-fill-strong";

const FIELD_INPUT =
  "w-full min-w-0 border-0 bg-transparent p-0 text-label font-[600] text-text-primary outline-none placeholder:font-[500] placeholder:text-text-tertiary";

const AVATAR_SHADE =
  "absolute inset-0 flex items-center justify-center rounded-item bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100";
const FOOTER_ACTION = "h-11 flex-1 rounded-item text-label";
const SWAP_MOTION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
};

const NOTE_COLORS = {
  error: "text-red-500 dark:text-red-400",
  success: "text-emerald-600 dark:text-emerald-400",
  neutral: "text-text-tertiary",
};

const FORM_LAYOUT = "flex min-h-0 flex-1 flex-col";
const BODY_LAYOUT =
  "flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3 [&>*]:shrink-0";
const FOOTER_LAYOUT = "flex gap-2 px-3 pt-1 pb-3";
const SPINNER_LOOK =
  "inline-block size-4 rounded-full border-2 border-current border-t-transparent animate-spin";
const AT_ROW = "flex items-center gap-0.5";
const AT_SIGN = "text-label font-[600] text-text-tertiary";
const LABEL_ROW =
  "flex items-center justify-between gap-2 text-caption tracking-[0.02em] text-text-secondary";
const COUNTER_LOOK = "text-text-tertiary tabular-nums";
const FIELD_STACK = "flex flex-col gap-1";
const AVATAR_ACTIONS = "flex gap-1.5";
const AVATAR_META = "flex min-w-0 flex-1 flex-col gap-1.5 pb-0.5";
const AVATAR_ROW = "relative flex items-end gap-3 p-3";
const AVATAR_BUTTON =
  "group relative shrink-0 cursor-pointer rounded-item border-0 bg-transparent p-0";
const AVATAR_LOOK = "border-0 bg-bg-panel";
const DISCORD_STATE_ROW =
  "flex items-center gap-1 truncate text-caption text-text-secondary";
const DISCORD_MUTED = "truncate text-label font-[500] text-text-tertiary";
const DISCORD_PLATE =
  "flex h-11 min-w-0 items-center gap-2.5 rounded-item bg-fill p-1.5 pr-1.5";
const DISCORD_DETAILS = "flex min-w-0 flex-1 flex-col leading-tight";
const DISCORD_ACTION = "h-8 shrink-0 rounded-control px-3 text-body";

type Translate = (key: string) => string;

const NAME_HINTS: Record<string, ((tr: Translate) => string) | undefined> = {
  ["checking"]: (tr) => tr("profile.edit.username_checking"),
  available: (tr) => tr("profile.edit.username_available"),
};

interface PanelProps {
  draft: Draft;
  errors: DraftError[];
  usernameStatus: NameState;
  saving: boolean;
  canSave: boolean;
  onChange: (patch: Partial<Draft>) => void;
  onPickAvatar: () => void;
  onCancel: () => void;
  onSave: () => void;
  /** the Discord account connected through OAuth; undefined while unknown */
  discord?: DiscordLink | null;
  /** opens the Discord OAuth page; absent: connecting is not possible here */
  onConnectDiscord?: () => void;
}

function handleErrorText(
  errors: DraftError[],
  status: NameState,
  tr: Translate,
): string | null {
  if (errors.includes("username_invalid")) {
    return tr("profile.edit.username_invalid");
  }
  if (status === "taken") return tr("profile.edit.username_taken");
  return null;
}

function handleHintText(status: NameState, tr: Translate): string | null {
  return NAME_HINTS[status]?.(tr) ?? null;
}

export default function ProfileEditPanel(props: PanelProps) {
  const {
    draft,
    errors,
    usernameStatus,
    saving,
    canSave,
    onChange: change,
    onPickAvatar: pickAvatar,
    onCancel: cancel,
    onSave: save,
    discord,
    onConnectDiscord: connectDiscord,
  } = props;
  const { t: tr } = useTr();
  const nameError = errors.includes("display_name_empty")
    ? tr("profile.edit.display_name_empty")
    : null;
  const usernameError = handleErrorText(errors, usernameStatus, tr);
  const usernameHint = handleHintText(usernameStatus, tr);
  const submit = (event: FormEvt<HTMLFormElement>) => {
    event.preventDefault();
    if (canSave) save();
  };

  return (
    <form className={FORM_LAYOUT} onSubmit={submit}>
      <div className={BODY_LAYOUT}>
        <AvatarSection
          draft={draft}
          onPickAvatar={pickAvatar}
          onRemoveAvatar={() => change({ avatarUrl: null })}
        />

        <Card title={tr("profile.edit.section_about")}>
          <NameInput
            value={draft.displayName}
            error={nameError}
            onChange={(displayName) => change({ displayName })}
          />
          <HandleInput
            value={draft.username}
            error={usernameError}
            hint={usernameHint}
            available={usernameStatus === "available"}
            onChange={(username) => change({ username })}
          />
          <AboutInput value={draft.bio} onChange={(bio) => change({ bio })} />
        </Card>

        <Card title={tr("profile.edit.section_integrations")}>
          <DiscordLinkRow discord={discord} onConnect={connectDiscord} />
        </Card>
      </div>

      <EditorFooter saving={saving} canSave={canSave} onCancel={cancel} />
    </form>
  );
}

function EditorFooter({
  saving,
  canSave,
  onCancel: cancel,
}: {
  saving: boolean;
  canSave: boolean;
  onCancel: () => void;
}) {
  const { t: tr } = useTr();
  const submitIndex = saving ? (
    <M.span key="saving" {...SWAP_MOTION} className={SPINNER_LOOK} />
  ) : (
    <M.span key="save" {...SWAP_MOTION}>
      {tr("profile.edit.save")}
    </M.span>
  );

  return (
    <div className={FOOTER_LAYOUT}>
      <Tap
        tone="strong"
        onClick={cancel}
        disabled={saving}
        className={FOOTER_ACTION}
      >
        {tr("common.cancel")}
      </Tap>
      <Tap
        type="submit"
        tone="primary"
        disabled={!canSave}
        animate={{ opacity: canSave || saving ? 1 : 0.4 }}
        className={FOOTER_ACTION}
      >
        <Presence mode="popLayout" initial={false}>
          {submitIndex}
        </Presence>
      </Tap>
    </div>
  );
}

function NameInput({
  value,
  error,
  onChange: change,
}: {
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const { t: tr } = useTr();
  const counter = `${value.length}/${NAME_LIMIT}`;
  return (
    <FieldShell
      label={tr("profile.edit.display_name")}
      counter={counter}
      note={error}
      error
    >
      <input
        value={value}
        maxLength={NAME_LIMIT}
        aria-invalid={Boolean(error)}
        onChange={(event) => change(event.target.value)}
        className={FIELD_INPUT}
      />
    </FieldShell>
  );
}

function HandleInput({
  value,
  error,
  hint,
  available,
  onChange: change,
}: {
  value: string;
  error: string | null;
  hint: string | null;
  available: boolean;
  onChange: (value: string) => void;
}) {
  const { t: tr } = useTr();
  return (
    <FieldShell
      label={tr("profile.edit.username")}
      note={error ?? hint}
      error={Boolean(error)}
      success={!error && available}
    >
      <span className={AT_ROW}>
        <span className={AT_SIGN}>@</span>
        <input
          value={value}
          maxLength={30}
          aria-invalid={Boolean(error)}
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => change(event.target.value.toLowerCase())}
          className={FIELD_INPUT}
        />
      </span>
    </FieldShell>
  );
}

function AboutInput({
  value,
  onChange: change,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t: tr } = useTr();
  return (
    <FieldShell
      label={tr("profile.edit.bio")}
      counter={`${value.length}/${BIO_LIMIT}`}
    >
      <textarea
        value={value}
        maxLength={BIO_LIMIT}
        rows={3}
        placeholder={tr("profile.no_bio")}
        onChange={(event) => change(event.target.value)}
        className={joinClass(
          FIELD_INPUT,
          "resize-none font-[500] leading-[1.3]",
        )}
      />
    </FieldShell>
  );
}

interface AvatarSectionProps {
  draft: Draft;
  onPickAvatar: () => void;
  onRemoveAvatar: () => void;
}

/** the avatar card at the top of the editor */
function AvatarSection({
  draft,
  onPickAvatar: pickAvatar,
  onRemoveAvatar: removeAvatar,
}: AvatarSectionProps) {
  const { t: tr } = useTr();
  const removeControl = <DeleteIcon size={14} />;

  return (
    <section
      className={joinClass(
        "relative isolate overflow-hidden rounded-item",
        CARD_SURFACE,
      )}
    >
      <div className={AVATAR_ROW}>
        <M.button
          type="button"
          onClick={pickAvatar}
          aria-label={tr("profile.edit.change_avatar")}
          whileTap={{ scale: 0.97 }}
          transition={SPRING_ANIM}
          className={AVATAR_BUTTON}
        >
          <Avatar user={draft} size={64} className={AVATAR_LOOK} />
          <span className={AVATAR_SHADE}>
            <CameraIcon size={20} />
          </span>
        </M.button>
        <div className={AVATAR_META}>
          <div className={AVATAR_ACTIONS}>
            <Tap tone="strong" onClick={pickAvatar} className={CHIP_CLASS}>
              <CameraIcon size={14} />
              {tr("profile.edit.change_avatar")}
            </Tap>
            <Presence initial={false}>
              {draft.avatarUrl ? (
                <M.span
                  key="remove-avatar"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={SPRING_ANIM}
                >
                  <Tap
                    tone="strong"
                    onClick={removeAvatar}
                    aria-label={tr("common.remove")}
                    title={tr("common.remove")}
                    className={ICON_CHIP_CLASS}
                  >
                    {removeControl}
                  </Tap>
                </M.span>
              ) : null}
            </Presence>
          </div>
          <span className={SUBTITLE_CLASS}>
            {tr("profile.edit.image_hint")}
          </span>
        </div>
      </div>
    </section>
  );
}

interface FieldShellProps {
  label: string;
  counter?: string;
  note?: string | null;
  error?: boolean;
  success?: boolean;
  children: ChildNode;
}

function toneFor(error?: boolean, success?: boolean): string {
  if (error) return NOTE_COLORS.error;
  if (success) return NOTE_COLORS.success;
  return NOTE_COLORS.neutral;
}

function FieldShell({
  label,
  counter,
  note,
  error,
  success,
  children,
}: FieldShellProps) {
  const hasNote = Boolean(note);
  return (
    <div className={FIELD_STACK}>
      <label className={joinClass(FIELD_PLATE, "flex-col gap-1 px-3 py-2")}>
        <span className={LABEL_ROW}>
          {label}
          {counter ? <span className={COUNTER_LOOK}>{counter}</span> : null}
        </span>
        {children}
      </label>
      {hasNote ? (
        <span
          className={joinClass("px-1 text-caption", toneFor(error, success))}
        >
          {note}
        </span>
      ) : null}
    </div>
  );
}

interface DiscordLinkRowProps {
  discord?: DiscordLink | null;
  onConnect?: () => void;
}

/**
 * Discord is proven with OAuth, never typed: the plate shows the connected account, or a
 * button that opens the Discord page in the browser.
 */
function DiscordLinkRow({ discord, onConnect }: DiscordLinkRowProps) {
  const { t: tr } = useTr();
  const actionLabel = discord
    ? tr("profile.edit.discord_reconnect")
    : tr("profile.edit.discord_connect");
  const badgeTone = discord ? "text-text-primary" : "text-text-tertiary";
  const details = discord ? (
    <>
      <span className={TITLE_CLASS}>@{discord.username}</span>
      <span className={DISCORD_STATE_ROW}>
        <CheckBadge size={11} className="shrink-0" />
        {tr("profile.edit.discord_connected")}
      </span>
    </>
  ) : (
    <span className={DISCORD_MUTED}>
      {tr("profile.edit.discord_not_connected")}
    </span>
  );

  return (
    <div className={DISCORD_PLATE}>
      <span
        className={joinClass(
          "flex size-8 shrink-0 items-center justify-center rounded-control bg-fill",
          badgeTone,
        )}
      >
        <DiscordIcon size={20} />
      </span>
      <span className={DISCORD_DETAILS}>{details}</span>
      {onConnect ? (
        <Tap
          tone={discord ? "strong" : "primary"}
          onClick={onConnect}
          className={DISCORD_ACTION}
        >
          {actionLabel}
        </Tap>
      ) : null}
    </div>
  );
}
