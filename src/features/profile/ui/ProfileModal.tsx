import { useEffect as useFx, useState as useS } from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import { LuLock as LockIcon } from "react-icons/lu";
import { cn as classNames } from "@/shared/lib";
import { useTranslation as useTr } from "@/languages";
import ModalDialog from "@/shared/ui/Dialog";
import { FLAT_BACKDROP_CLASS as FLAT_BACKDROP } from "@/shared/ui";
import type { ProfileDiscord as DiscordLink } from "@/shared/api";
import { MODULE_SURFACE as SURFACE_CLASS } from "./modules/ModuleCard";
import { ProfileModulesStatus as ModulesStatus } from "./modules/ProfileModulesStatus";
import type { ProfileLoadStatus as LoadPhase } from "../api/useMyProfile";
import type { DropdownMenuItem as MenuItem } from "@/shared/ui/DropdownMenu";
import type {
  ProfileCard as CardShape,
  ProfileFriends as FriendsInfo,
  ProfileFriendship as FriendshipInfo,
} from "../model/types";
import type { FriendsTab as FriendsPane } from "@/features/friends";
import { FriendMark as FriendBadge } from "./FriendMark";
import {
  ProfileAbout as About,
  ProfileIdentity as Identity,
} from "./ProfileIdentity";
import { ProfileOwnerContext as OwnerContext } from "./modules/profileOwner";
import { ProfileActions as Actions } from "./ProfileActions";
import { LeaveProfileProvider as LeaveProvider } from "./modules/ProfileLinks";
import { ProfileModules as ModuleGrid } from "./modules/ProfileModules";
import { useGlideHeight as useGlide } from "./modules/useGlideHeight";
import EditPanel, {
  EDIT_PANEL_WIDTH as PANEL_WIDTH,
} from "./edit/ProfileEditPanel";
import {
  useProfileEditor as useEditor,
  type ProfileSaveHandler as SaveHandler,
} from "./edit/useProfileEditor";

const WINDOW_WIDTH = 820;
const PANEL_GAP = 12;
const SPRING_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const PANEL_TONE_CLASS = "rounded-panel bg-[#eeeef1] dark:bg-[#161618]";
const PANEL_SHADOW_CLASS =
  "min-h-0 !rounded-[16px] shadow-[0_24px_80px_rgba(0,0,0,0.35)]";
const PANEL_CLASS = classNames(PANEL_TONE_CLASS, PANEL_SHADOW_CLASS);
// the dialog is only a frame here: the profile and the editor are two cards inside it
const FRAME_CLASS =
  "!overflow-visible !rounded-none !bg-transparent p-0 !shadow-none !backdrop-blur-none !backdrop-saturate-100 transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]";
const WIDTH_TWEEN = "width 300ms cubic-bezier(0.22, 1, 0.36, 1)";

const STAGE_CLASS = "relative";
const STAGE_CARD_CLASS =
  "@container relative flex shrink-0 flex-col overflow-hidden";
const SCROLL_CLASS = "relative min-h-0 flex-1 overflow-y-auto";
const BODY_STACK_CLASS = "relative flex flex-col gap-5 p-5";
const SHELL_ROW_CLASS = "flex min-h-0 flex-1 items-stretch";
const EDITOR_SLOT_CLASS = "flex min-h-0 shrink-0 justify-start";
const EDITOR_CARD_CLASS = "flex flex-col overflow-hidden";
const NOTICE_WRAP_CLASS =
  "flex flex-col items-center justify-center gap-2 rounded-item px-6 py-10 text-center";
const NOTICE_ICON_WRAP_CLASS =
  "flex size-11 items-center justify-center rounded-full bg-fill text-text-secondary";
const NOTICE_TEXT_STACK_CLASS = "flex flex-col gap-0.5";
const NOTICE_TITLE_CLASS = "text-title font-[600] text-text-primary";
const NOTICE_TEXT_CLASS = "text-body text-text-tertiary";
const BADGE_ROW_CLASS = "flex items-baseline gap-2";
const HEADER_GRID_CLASS = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-6";
const SKELETON_GRID_CLASS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6";
const SKELETON_AVATAR_CLASS =
  "size-[72px] shrink-0 animate-pulse rounded-item bg-fill-hover";
const SKELETON_NAME_CLASS =
  "h-[28px] w-[180px] max-w-full animate-pulse rounded-control bg-fill-hover";
const SKELETON_HANDLE_CLASS =
  "h-[15px] w-[110px] animate-pulse rounded-control bg-fill";
const SKELETON_BUTTON_CLASS =
  "h-[34px] w-[96px] animate-pulse rounded-full bg-fill-hover";
const SKELETON_CIRCLE_CLASS = "size-[34px] animate-pulse rounded-full bg-fill";
const SKELETON_ROW_CLASS = "flex min-w-0 items-center gap-4";
const SKELETON_STACK_CLASS = "flex min-w-0 flex-col gap-2";
const SKELETON_ACTIONS_CLASS = "flex items-center gap-2";
const HEADER_STACK_CLASS = "flex min-w-0 flex-col gap-3";

/** plain cross-fade for the loading placeholders */
function fadeMotion(duration: number) {
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration, ease: SPRING_EASE },
  };
}

function riseMotion(offset: number, duration: number) {
  return {
    initial: { opacity: 0, y: offset },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0 },
    transition: { duration, ease: SPRING_EASE },
  };
}

const STATUS_MOTION = fadeMotion(0.16);
const MODULES_MOTION = riseMotion(10, 0.28);
const NOTICE_MOTION = riseMotion(8, 0.24);
const HEADER_MOTION = riseMotion(6, 0.24);
const BIO_MOTION = riseMotion(4, 0.22);

export interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: CardShape;
  /** initial profile fetch in progress (e.g. opening another user's profile) */
  loading?: boolean;
  isOwner?: boolean;
  /** owner saved the edit panel; throw to keep it open and show an error */
  onSaveProfile?: SaveHandler;
  /** the owner's Discord connection for the editor; undefined while unknown */
  discord?: DiscordLink | null;
  /** opens Discord's OAuth page to connect the account */
  onConnectDiscord?: () => void;
  /** reads an api card again, for one that could not be read */
  onRetryModule?: (moduleId: string) => Promise<void> | void;

  /** loading the modules from the api; absent for a profile whose modules are given (fixtures) */
  modulesStatus?: LoadPhase;
  onRetryProfile?: () => void;
  /** the owner's menu of each card (settings, hide or show) */
  cardMenu?: (key: string) => MenuItem[];
  /** opens what fills an empty card, when the owner fills it by hand */
  onConfigureModule?: (key: string) => (() => void) | undefined;
  onShare?: () => void;
  friends?: FriendsInfo;
  friendship?: FriendshipInfo;
  incomingRequests?: number;
  onOpenFriends?: (tab: FriendsPane) => void;
  onModuleLayoutChange?: (layout: string[][]) => void;
}

interface StageProps {
  phase?: LoadPhase;
  retryProfile?: () => void;
  cards?: CardShape["modules"];
  columns?: CardShape["moduleLayout"];
  owner?: boolean;
  editing: boolean;
  close: () => void;
  onLayoutChange?: (layout: string[][]) => void;
  retryModule?: (moduleId: string) => Promise<void> | void;
  menuFor?: (key: string) => MenuItem[];
  configureFor?: (key: string) => (() => void) | undefined;
}

function ModulesStage({
  phase,
  retryProfile,
  cards: entries,
  columns,
  owner,
  editing: inEdit,
  close,
  onLayoutChange,
  retryModule,
  menuFor,
  configureFor,
}: StageProps) {
  const stageRef = useGlide<HTMLDivElement>();
  const pendingStatus = phase && phase !== "ready" ? phase : null;
  const visibleCards = entries && entries.length > 0 ? entries : null;
  const ownerTools = owner;

  const body = (() => {
    if (pendingStatus) {
      return (
        <M.div key={`status-${pendingStatus}`} {...STATUS_MOTION}>
          <ModulesStatus
            status={pendingStatus}
            onRetry={pendingStatus === "loading" ? undefined : retryProfile}
          />
        </M.div>
      );
    }
    if (visibleCards) {
      return (
        <M.div key="modules-ready" {...MODULES_MOTION}>
          <LeaveProvider onLeave={close}>
            <ModuleGrid
              modules={visibleCards}
              layout={columns}
              editable={ownerTools && !inEdit}
              onLayoutChange={onLayoutChange}
              onRetryModule={ownerTools ? retryModule : undefined}
              cardMenu={ownerTools ? menuFor : undefined}
              onConfigure={ownerTools ? configureFor : undefined}
            />
          </LeaveProvider>
        </M.div>
      );
    }
    if (owner) return null;
    return (
      <M.div key="profile-private" {...NOTICE_MOTION}>
        <PrivateNotice />
      </M.div>
    );
  })();

  return (
    <div ref={stageRef} className={STAGE_CLASS}>
      <Presence mode="popLayout" initial={false}>
        {body}
      </Presence>
    </div>
  );
}

function PrivateNotice() {
  const { t: tr } = useTr();
  return (
    <div className={classNames(NOTICE_WRAP_CLASS, SURFACE_CLASS)}>
      <div className={NOTICE_ICON_WRAP_CLASS}>
        <LockIcon size={18} />
      </div>
      <div className={NOTICE_TEXT_STACK_CLASS}>
        <span className={NOTICE_TITLE_CLASS}>
          {tr("profile.private_title")}
        </span>
        <span className={NOTICE_TEXT_CLASS}>
          {tr("profile.private_description")}
        </span>
      </div>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div aria-hidden className={SKELETON_GRID_CLASS}>
      <div className={SKELETON_ROW_CLASS}>
        <div className={SKELETON_AVATAR_CLASS} />
        <div className={SKELETON_STACK_CLASS}>
          <div className={SKELETON_NAME_CLASS} />
          <div className={SKELETON_HANDLE_CLASS} />
        </div>
      </div>
      <div className={SKELETON_ACTIONS_CLASS}>
        <div className={SKELETON_BUTTON_CLASS} />
        <div className={SKELETON_CIRCLE_CLASS} />
      </div>
    </div>
  );
}

/** a friend's profile names the friendship beside the badges */
function decorateFriend(
  profile: CardShape,
  friendship?: FriendshipInfo,
): CardShape {
  if (friendship?.status !== "friends") return profile;
  const badge = (
    <span className={BADGE_ROW_CLASS}>
      {profile.badge}
      <FriendBadge since={friendship.since} />
    </span>
  );
  return { ...profile, badge };
}

function useWindowWidth(): number {
  const [width, setWidth] = useS(() => window.innerWidth);
  useFx(() => {
    const sync = () => setWidth(window.innerWidth);
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  return width;
}

export default function ProfileModal(props: ProfileModalProps) {
  const {
    open,
    onClose: close,
    profile,
    loading: busy = false,
    isOwner: owner,
    onSaveProfile: saveProfile,
    discord,
    onConnectDiscord: connectDiscord,
    onRetryModule: retryModule,
    cardMenu: menuFor,
    onConfigureModule: configureFor,
    modulesStatus: modulesPhase,
    onRetryProfile: retryProfile,
    onShare: share,
    friends,
    friendship,
    incomingRequests: requests,
    onOpenFriends: openFriends,
    onModuleLayoutChange: layoutChanged,
  } = props;
  const editor = useEditor(profile, saveProfile);
  const { editing: inEdit, preview: shown } = editor;
  const identity = decorateFriend(shown, owner ? undefined : friendship);
  const windowWidth = useWindowWidth();
  const hasBio = Boolean(shown.bio?.trim());
  // the dialog leaves 16px each side and the editor takes its panel and gap
  const panelSpace = inEdit ? PANEL_WIDTH + PANEL_GAP : 0;

  const onDialogChange = (next: boolean) => {
    if (next) return;
    // escape / backdrop leave the editor first, a second press closes the profile
    if (inEdit) editor.cancel();
    else close();
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onDialogChange}
      maxWidth={WINDOW_WIDTH + panelSpace}
      backdropClassName={FLAT_BACKDROP}
      className={FRAME_CLASS}
    >
      <div className={SHELL_ROW_CLASS}>
        <div
          className={classNames(
            PANEL_CLASS,
            // a fixed width: the frame widens around it when the editor opens, so the profile's
            // text never reflows mid-transition
            // the card only clips (rounded); the square scroller inside it does the scrolling,
            // because backdrop-blur near the edge of a rounded scroller flickers
            STAGE_CARD_CLASS,
          )}
          style={{
            // a pixel width (not min()/calc) so it transitions in step with the dialog frame
            width: Math.min(WINDOW_WIDTH, windowWidth - 32 - panelSpace),
            transition: WIDTH_TWEEN,
          }}
        >
          <div className={SCROLL_CLASS}>
            <div className={BODY_STACK_CLASS}>
              <Presence mode="popLayout" initial={false}>
                {busy ? (
                  <M.div key="profile-header-loading" {...STATUS_MOTION}>
                    <HeaderSkeleton />
                  </M.div>
                ) : (
                  <M.div
                    key="profile-header-ready"
                    {...HEADER_MOTION}
                    className={classNames(
                      HEADER_GRID_CLASS,
                      hasBio ? "items-start" : "items-center",
                    )}
                  >
                    <div className={HEADER_STACK_CLASS}>
                      <Identity
                        profile={identity}
                        onPickAvatar={inEdit ? editor.pickAvatar : undefined}
                      />
                      <Presence initial={false}>
                        {hasBio ? (
                          <M.div key="profile-bio" {...BIO_MOTION}>
                            <About bio={shown.bio} person={identity} />
                          </M.div>
                        ) : null}
                      </Presence>
                    </div>
                    <Actions
                      links={shown.links}
                      friends={friends}
                      onShare={share}
                      friendship={owner ? undefined : friendship}
                      onEdit={owner && !inEdit ? editor.start : undefined}
                      incomingRequests={owner ? requests : undefined}
                      onOpenFriends={openFriends}
                    />
                  </M.div>
                )}
              </Presence>

              <OwnerContext.Provider value={identity}>
                <ModulesStage
                  phase={busy ? "loading" : modulesPhase}
                  retryProfile={retryProfile}
                  cards={shown.modules}
                  columns={shown.moduleLayout}
                  owner={owner}
                  editing={inEdit}
                  close={close}
                  onLayoutChange={layoutChanged}
                  retryModule={retryModule}
                  menuFor={menuFor}
                  configureFor={configureFor}
                />
              </OwnerContext.Provider>
            </div>
          </div>
        </div>

        <Presence initial={false}>
          {inEdit && editor.draft ? (
            <M.aside
              key="profile-editor"
              // the slot grows to push the profile left, the card glides in beside it
              initial={{ width: 0 }}
              animate={{ width: PANEL_WIDTH + PANEL_GAP }}
              exit={{ width: 0 }}
              transition={{ duration: 0.3, ease: SPRING_EASE }}
              className={EDITOR_SLOT_CLASS}
              style={{ paddingLeft: PANEL_GAP }}
            >
              <M.div
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.3, ease: SPRING_EASE }}
                className={classNames(PANEL_CLASS, EDITOR_CARD_CLASS)}
                style={{ width: PANEL_WIDTH, minWidth: PANEL_WIDTH }}
              >
                <EditPanel
                  draft={editor.draft}
                  errors={editor.errors}
                  usernameStatus={editor.usernameStatus}
                  saving={editor.saving}
                  canSave={editor.canSave}
                  onChange={editor.change}
                  onPickAvatar={editor.pickAvatar}
                  onCancel={editor.cancel}
                  onSave={() => void editor.save()}
                  discord={discord}
                  onConnectDiscord={connectDiscord}
                />
              </M.div>
            </M.aside>
          ) : null}
        </Presence>
      </div>
      {editor.fileInput}
    </ModalDialog>
  );
}
