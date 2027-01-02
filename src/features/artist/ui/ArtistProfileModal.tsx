import {
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "@/languages";
import { CloseLine } from "@mingcute/react";
import Dialog from "@/shared/ui/Dialog";
import { openExternalUrl } from "@/shared/lib/openExternal";
import {
  DIALOG_BODY_14_CLASS,
  DialogHeader,
  FLAT_BACKDROP_CLASS,
  FLAT_PANEL_CLASS,
  Panel,
  ScrollableText,
} from "@/shared/ui";
import CoverImage from "../../covers/ui/CoverImage";
import { toMaxQualityAvatarUrl } from "@/shared/api";
import { useScrollFadeMask } from "@/shared/hooks";
import ArtistVerifiedBadge from "./ArtistVerifiedBadge";

interface ArtistProfileModalProps {
  open: boolean;
  onClose: () => void;
  name: string;
  verified?: boolean;
  fallbackImageUrl?: string;
  bio?: string;
}

/** markdown link, bold run, or a bare web address: whichever comes first in the bio text */
const INLINE_PATTERN =
  /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(https?:\/\/[^\s<]+)/g;
const LINK_CLASS =
  "text-text-primary underline decoration-text-tertiary/60 underline-offset-[3px] hover:decoration-text-primary cursor-pointer transition-colors";
const GENIUS_ORIGIN = "https://genius.com";

const HEADING_PREFIXES: [string, number][] = [
  ["### ", 4],
  ["## ", 3],
  ["# ", 2],
];

function openBioLink(
  event: ReactMouseEvent<HTMLAnchorElement>,
  href: string,
): void {
  event.preventDefault();
  event.stopPropagation();
  openExternalUrl(href);
}

function bioLink(key: string, href: string, label: string): ReactNode {
  return (
    <a
      key={key}
      href={href}
      className={LINK_CLASS}
      onClick={(event) => openBioLink(event, href)}
    >
      {label}
    </a>
  );
}

// turns inline markdown links, bold text and bare urls into elements
function renderInlineText(text: string): ReactNode {
  const nodes: ReactNode[] = [];
  let copiedTo = 0;

  INLINE_PATTERN.lastIndex = 0;
  let match = INLINE_PATTERN.exec(text);
  while (match !== null) {
    const [, linkLabel, linkHref, boldText, bareUrl] = match;
    if (match.index > copiedTo) {
      nodes.push(text.slice(copiedTo, match.index));
    }

    if (linkLabel && linkHref) {
      const raw = linkHref.trim();
      const href = raw.startsWith("/") ? GENIUS_ORIGIN + raw : raw;
      nodes.push(bioLink(`${match.index}-link`, href, linkLabel.trim()));
    } else if (boldText) {
      nodes.push(
        <strong
          key={`${match.index}-bold`}
          className="font-[600] text-text-primary"
        >
          {boldText}
        </strong>,
      );
    } else if (bareUrl) {
      nodes.push(bioLink(`${match.index}-url`, bareUrl, bareUrl));
    }

    copiedTo = INLINE_PATTERN.lastIndex;
    match = INLINE_PATTERN.exec(text);
  }

  if (copiedTo < text.length) {
    nodes.push(text.slice(copiedTo));
  }

  return nodes.length === 1 ? nodes[0] : <>{nodes}</>;
}

// failsafe for unformatted plain text with smushed list items
function fixRunTogetherText(bio: string): string {
  return bio
    .replace(/(Дискография)(Официальный)/g, "$1\n\n• $2")
    .replace(
      /(сайт|ВКонтакте|канал|#\d|TikTok)(Официальный|Сообщество|Страница|Телеграм|YouTube|TikTok|Twitch)/g,
      "$1\n• $2",
    );
}

/** the heading text when the trimmed line is one (wrapped in double stars or a markdown hash heading), else null */
function headingTextOf(trimmed: string): string | null {
  for (const [prefix, cut] of HEADING_PREFIXES) {
    if (trimmed.startsWith(prefix)) return trimmed.slice(cut);
  }
  const wrappedInStars =
    trimmed.startsWith("**") && trimmed.endsWith("**") && trimmed.length > 4;
  return wrappedInStars ? trimmed.slice(2, -2) : null;
}

function isBulletLine(trimmed: string): boolean {
  return trimmed.startsWith("• ") || trimmed.startsWith("- ");
}

// formats genius biography blocks, bullet lists, headings and interactive links
function BioContent({ bio }: { bio: string }) {
  const lines = fixRunTogetherText(bio).split("\n");

  return (
    <div className="space-y-[4px]">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="h-[6px]" />;

        // section heading
        const heading = headingTextOf(trimmed);
        if (heading !== null) {
          return (
            <div
              key={index}
              className="font-[600] text-text-primary text-body pt-[10px] pb-[2px] first:pt-0"
            >
              {renderInlineText(heading)}
            </div>
          );
        }

        // list item: bullet or dash
        if (isBulletLine(trimmed)) {
          return (
            <div
              key={index}
              className="flex items-start gap-[6px] pl-[4px] py-[1px]"
            >
              <span className="text-text-tertiary select-none text-caption leading-[1.6]">
                •
              </span>
              <span className="flex-1 min-w-0">
                {renderInlineText(trimmed.slice(2))}
              </span>
            </div>
          );
        }

        return (
          <p key={index} className="m-0">
            {renderInlineText(line)}
          </p>
        );
      })}
    </div>
  );
}

function ArtistModalAvatar({ src, name }: { src?: string; name: string }) {
  if (!src) {
    return (
      <div className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-fill text-title font-[600] text-text-tertiary">
        {name.charAt(0).toUpperCase()}
      </div>
    );
  }
  return (
    <div className="relative h-[36px] w-[36px] shrink-0 overflow-hidden rounded-full bg-fill">
      <CoverImage
        src={src}
        alt={name}
        fill
        sizes="36px"
        className="object-cover object-center"
        draggable={false}
      />
    </div>
  );
}

// compact artist profile modal with the avatar and the formatted bio
export default function ArtistProfileModal({
  open,
  onClose,
  name,
  verified,
  fallbackImageUrl,
  bio,
}: ArtistProfileModalProps) {
  const { t } = useTranslation();
  const avatarSrc = toMaxQualityAvatarUrl(fallbackImageUrl);
  const bioRef = useRef<HTMLDivElement>(null);
  // dynamic edge fade matching search modal scroll behaviour
  const [bioMask, syncBioMask] = useScrollFadeMask(
    bioRef,
    open,
    {
      threshold: 2,
      fade: 7,
      initial: "linear-gradient(to bottom, black 0%, black 100%)",
    },
    bio,
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      maxWidth={440}
      animateHeight
      backdropClassName={FLAT_BACKDROP_CLASS}
      className={FLAT_PANEL_CLASS}
    >
      <div className={DIALOG_BODY_14_CLASS}>
        <div className="flex items-center gap-[10px]">
          <ArtistModalAvatar src={avatarSrc} name={name} />

          <DialogHeader
            className="min-w-0 flex-1 items-center"
            title={
              <span className="flex min-w-0 items-center gap-[6px]">
                <ScrollableText text={name} className="shrink min-w-0" />
                {/* twitter / md3 wavy verified badge, nudged down: flex centers on
                    the line box, caps sit a touch lower */}
                {verified ? (
                  <ArtistVerifiedBadge className="h-[18px] w-[18px] shrink-0 translate-y-[1px] text-[#1d9bf0]" />
                ) : null}
              </span>
            }
            trailing={
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={onClose}
                className="-mr-[6px] inline-flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent p-0 text-text-tertiary transition-colors hover:bg-fill hover:text-text-primary"
              >
                <CloseLine size={17} />
              </button>
            }
          />
        </div>

        {bio ? (
          <Panel className="overflow-hidden">
            <div
              ref={bioRef}
              onScroll={syncBioMask}
              className="max-h-[320px] overflow-y-auto px-[14px] py-[12px] text-body font-[400] leading-[1.6] text-text-secondary select-text"
              style={{
                WebkitMaskImage: bioMask,
                maskImage: bioMask,
              }}
            >
              <BioContent bio={bio} />
            </div>
          </Panel>
        ) : (
          <Panel className="flex h-[88px] items-center justify-center px-[14px] text-center text-body text-text-tertiary">
            {t("artist.no_biography")}
          </Panel>
        )}
      </div>
    </Dialog>
  );
}
