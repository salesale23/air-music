import {
  useEffect as useEff,
  useLayoutEffect as useLayout,
  useRef as useBox,
  useState as useS,
  type MouseEvent as PointerEvent,
} from "react";
import { motion as M } from "framer-motion";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import {
  balanceColumns as evenColumns,
  hiddenColumns as foldedColumns,
  reconcileLayout as normalizeLayout,
  sameLayout as layoutsEqual,
  visibleColumns as shownColumns,
  type ModuleLayout as Layout,
} from "../../lib/moduleLayout";
import { isModuleEmpty as moduleIsEmpty } from "../../api/profileModules";
import type { ProfileModule as CardModule } from "../../model/types";
import type { DropdownMenuItem as MenuEntry } from "@/shared/ui/DropdownMenu";
import { CardMenu as CardContextMenu } from "./CardMenu";
import { HiddenModules as FoldedCards } from "./HiddenModules";
import { ProfileModuleView as ModuleView } from "./ProfileModuleView";
import {
  boxOf as rectOf,
  glideAligned as alignCards,
  type Box as Rect,
} from "./dragMotion";
import { useFollowWhileDragging as usePointerFollow } from "./useFollowWhileDragging";
import { useGlideHeight as useAnimatedHeight } from "./useGlideHeight";
import { useModuleDrag as useCardDrag } from "./useModuleDrag";

const SPRING_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const SLOT_BASE_CLASS =
  "group/card relative grid grid-rows-[1fr] rounded-item transition-[grid-template-rows,margin,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] has-[[data-module-empty]]:-mt-5 has-[[data-module-empty]]:grid-rows-[0fr] has-[[data-module-empty]]:opacity-0";
const DRAG_CURSOR_CLASS = "touch-none cursor-grab active:cursor-grabbing";
const LIFTED_CLASS =
  "relative z-20 bg-white dark:bg-[#161618] shadow-[0_16px_40px_rgb(0_0_0/0.35)]";
const BODY_CLASS = "flex min-h-0 flex-col overflow-hidden";
const NO_MODULES_CLASS =
  "col-span-2 m-0 flex min-h-24 items-center justify-center rounded-item border border-dashed border-border-primary px-6 text-center text-body text-text-tertiary transition-colors duration-150";
const PAGE_ROOT_CLASS = "relative flex flex-col gap-5";
const DRAGGING_ROOT_CLASS = "cursor-grabbing select-none";
const MENU_ANCHOR_CLASS = "absolute top-0 left-0 size-0";
const COLUMN_GRID_CLASS = "grid grid-cols-2 items-start gap-3";
const COLUMN_STACK_CLASS = "flex min-w-0 flex-col gap-3";
const EMPTY_DRAG_BORDER_CLASS = "border-text-tertiary text-text-secondary";
const IDLE_CURSOR_CLASS = "cursor-default";

interface KeyedCard {
  key: string;
  module: CardModule;
}

interface MenuAnchorState {
  key: string;
  position: { x: number; y: number };
}

/** cards from the api use their id as key; fixture cards use their kind, numbered if it repeats */
function keyCards(list: CardModule[]): KeyedCard[] {
  const seen = new Map<string, number>();
  const keyed: KeyedCard[] = [];
  for (const item of list ?? []) {
    if (!item) continue;
    if (item.id) {
      keyed.push({ key: item.id, module: item });
      continue;
    }
    const nth = (seen.get(item.kind) ?? 0) + 1;
    seen.set(item.kind, nth);
    keyed.push({
      key: nth > 1 ? `${item.kind}-${nth}` : item.kind,
      module: item,
    });
  }
  return keyed;
}

interface ProfileModulesProps {
  modules: CardModule[];
  layout?: Layout;
  editable?: boolean;
  onLayoutChange?: (layout: Layout) => void;
  /** re-reads an api card that failed to load */
  onRetryModule?: (moduleId: string) => Promise<void> | void;
  /** owner-only card menu entries (hide, show, settings); empty when there is none */
  cardMenu?: (key: string) => MenuEntry[];
  /** opens the picker for an empty card (lyrics or playlist) when one exists */
  onConfigure?: (key: string) => (() => void) | undefined;
}

export function ProfileModules({
  modules: sourceModules,
  layout: savedLayout,
  editable,
  onLayoutChange,
  onRetryModule,
  cardMenu,
  onConfigure,
}: ProfileModulesProps) {
  const { t: tr } = useTr();
  const indexed = keyCards(sourceModules);
  const keys = indexed.map((entry) => entry.key);
  const byKey = new Map(indexed.map((entry) => [entry.key, entry.module]));
  const signature = keys.join("|");
  const balanced = () => evenColumns(normalizeLayout(savedLayout, keys));
  const [arranged, setArranged] = useS(balanced);
  // an incoming layout (fetched or saved on the server) overrides the local arrangement
  const [origin, setOrigin] = useS({ layout: savedLayout, signature });
  if (origin.layout !== savedLayout || origin.signature !== signature) {
    setOrigin({ layout: savedLayout, signature });
    setArranged(balanced());
  }
  const layout = normalizeLayout(arranged, keys);

  const gridRef = useAnimatedHeight<HTMLDivElement>();
  const {
    containerRef: rootRef,
    cardRef: registerCard,
    cards: cardEls,
    onPointerDown: beginDrag,
    draggingKey: heldKey,
    followPointer: moveWithPointer,
  } = useCardDrag(layout, setArranged, onLayoutChange);
  const settledBoxes = useBox(new Map<string, Rect>());
  const settledLayout = useBox<Layout | null>(null);
  const shownKeys = useBox(new Set<string>());

  useLayout(() => {
    const previous = settledLayout.current;
    if (previous && heldKey === null && !layoutsEqual(previous, layout)) {
      alignCards(cardEls, settledBoxes.current);
    }
    settledLayout.current = layout;
    const boxes = new Map<string, Rect>();
    for (const [key, el] of cardEls) boxes.set(key, rectOf(el));
    settledBoxes.current = boxes;
  });

  useEff(() => {
    shownKeys.current = new Set(signature ? signature.split("|") : []);
  }, [signature]);

  usePointerFollow(heldKey !== null, moveWithPointer);

  const folded = new Set(foldedColumns(layout).flat());
  const [menu, setMenu] = useS<MenuAnchorState | null>(null);
  const menuItems = menu && cardMenu ? cardMenu(menu.key) : [];
  // a fresh profile has every card hidden until the owner drags one back up
  const nothingShown = shownColumns(layout).every(
    (column) => column.length === 0,
  );

  const openMenu = (key: string, event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (heldKey !== null) return;
    setMenu({ key, position: { x: event.clientX, y: event.clientY } });
  };

  function buildCard(key: string, entranceIndex = 0) {
    const item = byKey.get(key);
    if (!item) return null;
    const empty = moduleIsEmpty(item);
    const configurable = Boolean(onConfigure?.(key));
    const canDrag = Boolean(editable) && (!empty || configurable);

    return (
      <div
        key={key}
        ref={registerCard(key)}
        onPointerDown={canDrag ? beginDrag(key) : undefined}
        onContextMenu={
          editable && cardMenu ? (event) => openMenu(key, event) : undefined
        }
        className={cx(
          // an empty card flags itself, folding its slot to zero height; the negative margin
          // absorbs the column gap and both animate back once the card finally has content
          SLOT_BASE_CLASS,
          canDrag ? DRAG_CURSOR_CLASS : false,
          empty ? IDLE_CURSOR_CLASS : false,
          heldKey === key ? LIFTED_CLASS : false,
        )}
      >
        <M.div
          initial={shownKeys.current.has(key) ? false : { opacity: 0, y: 8 }}
          animate={{
            opacity: folded.has(key) && heldKey !== key ? 0.6 : 1,
            y: 0,
          }}
          transition={{
            duration: 0.26,
            delay: Math.min(entranceIndex * 0.035, 0.18),
            ease: SPRING_EASE,
          }}
          className={BODY_CLASS}
        >
          <ModuleView
            module={item}
            onRetry={onRetryModule}
            onConfigure={editable ? onConfigure?.(key) : undefined}
            // keep the card mounted while hidden or held, so it can still be dragged
            hideWhenIdle={!folded.has(key) && heldKey !== key}
          />
        </M.div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={cx(PAGE_ROOT_CLASS, heldKey ? DRAGGING_ROOT_CLASS : false)}
    >
      <div className={MENU_ANCHOR_CLASS}>
        <CardContextMenu
          items={menuItems}
          position={menu?.position ?? null}
          onClose={() => setMenu(null)}
        />
      </div>
      <div ref={gridRef} className={COLUMN_GRID_CLASS}>
        {shownColumns(layout).map((column, columnIndex) => (
          <div key={columnIndex} className={COLUMN_STACK_CLASS}>
            {column.map((key, rowIndex) =>
              buildCard(key, rowIndex * 2 + columnIndex),
            )}
          </div>
        ))}
        {/* leaving cards skip the exit animation: useGlideHeight is the only animator of the
            grid height, so an exiting zone would throw it out of sync with the hidden list */}
        {editable && nothingShown ? (
          <p
            className={cx(
              NO_MODULES_CLASS,
              heldKey ? EMPTY_DRAG_BORDER_CLASS : false,
            )}
          >
            {tr("profile.shown_empty")}
          </p>
        ) : null}
      </div>
      {editable ? (
        <FoldedCards
          columns={foldedColumns(layout)}
          dragging={heldKey !== null}
          renderCard={buildCard}
        />
      ) : null}
    </div>
  );
}
