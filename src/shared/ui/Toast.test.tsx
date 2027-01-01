import React, { act as reactAct, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, vi, it } from "vitest";
import * as ReactDOMClient from "react-dom/client";
import { MemoryRouter as Router } from "react-router-dom";
import * as toastModule from "./Toast";

const { createRoot } = ReactDOMClient;
const {
  TOAST_PERSISTENT: PERSISTENT,
  ToastProvider: Provider,
  showToast: emitToast,
  useToast,
} = toastModule;
const act = reactAct;
type RootHandle = ReturnType<typeof createRoot>;

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("framer-motion", () => {
  const registry: Record<string, any> = {};
  const createElement = React.createElement;

  const buildMotionElement = (tag: string) => {
    const cached = registry[tag];
    if (cached) return cached;
    registry[tag] = React.forwardRef((props: any, ref: any) => {
      const {
        children,
        className,
        style,
        layout,
        initial,
        animate,
        exit,
        transition,
        whileHover,
        whileTap,
        whileDrag,
        ...rest
      } = props;
      void [
        layout,
        initial,
        animate,
        exit,
        transition,
        whileHover,
        whileTap,
        whileDrag,
      ];
      return createElement(tag, { className, ref, style, ...rest }, children);
    });
    return registry[tag];
  };

  const useMotionValue = (initialValue: number) => ({
    get: () => initialValue,
    stop: () => {},
  });
  const AnimatePresence = ({ children }: any) => <>{children}</>;
  const motionProxy = new Proxy(
    {},
    {
      get: (_target, tag: string) => buildMotionElement(tag),
    },
  );

  return {
    MotionGlobalConfig: { skipAnimations: Boolean(0) },
    useMotionValue,
    AnimatePresence,
    motion: motionProxy,
  };
});

const FIRST_TITLE = "First Title";
const SECOND_TITLE = "Second Title";
const INFO = "info";
const SUCCESS = "success";
const LOADER = "loader";
const FIRST_DESC = "First Description";
const SECOND_DESC = "Second Description";
const ACTION_1 = "Action 1";
const ACTION_2 = "Action 2";
const FIRE_1_SELECTOR = '[data-testid="fire-toast-1"]';
const FIRE_2_SELECTOR = '[data-testid="fire-toast-2"]';
const ICON_SELECTOR = '[data-testid="my-icon"]';
const GRID_CARD = ".grid > div";
const BUTTON = "button";
const POINTER_AUTO = "pointer-events-auto";
const POINTER_NONE = "pointer-events-none";
const DISMISS_TOP = "Dismiss Top";
const CHECK_TITLE = "Checkmark title";
const LOADER_TITLE = "Loader title";
const PROCESSING = "Processing...";
const SPIN = ".animate-spin";
const CUSTOM_CARD = "Custom card";
const UNDO = "Undo";
const PADDING_CLASSES = ["pr-[5px]", "py-[5px]", "pl-[12px]"];
const MIN_HEIGHT_CLASS = "min-h-[38px]";
const HEIGHT_PX = "38px";
const PLAIN = "Plain notification";
const JOB_ID = "job-123";
const SPOTIFY_SOURCE = "spotify";
const SOURCE_URL = "https://open.spotify.com/playlist/test";
const JOB_STATUS = "running";
const JOB_RESULT = { imported: 15, skipped: 0, total: 30 };
const NOT_REQUIRED = false;
const LOADED_COUNT = "15";
const TOTAL_COUNT = "30";
const TOAST_1 = "Toast 1";
const TOAST_2 = "Toast 2";
const TOAST_3 = "Toast 3";
const TOAST_4 = "Toast 4";
const TOAST_5 = "Toast 5";
const TOAST_6 = "Toast 6";
const STICKY = "Sticky loader";
const STICKY_ID = "sticky-bottom";
const TRANSIENT = "Transient 1";
const NOTE_4 = "Note 4";
const NOTE_2 = "Note 2";
const NOTE_1 = "Note 1";
const TIMED = "Timed";
const TIMED_3 = "timed-3";
const TIMED_4 = "timed-4";
const NOTE_4_ID = "note-4";
const NOTE_ID = "note";
const FRIEND_REQUEST = "Sent you a friend request";
const KIRA = "Kira";
const ACCEPT = "Accept";
const ELDEN = "Elden";
const PROFILE_NOTE_ID = "note-profile";
const PLAYING = "Playing track";
const ARTIST_SONG = "Artist - Song";

const SUITE = "Toast Batches & Stacking";
const T_SINGLE = "renders a single toast in the main slot";
const T_STACKS =
  "stacks multiple notifications as full cards in the batch deck instead of mock slabs";
const T_PROMOTES =
  "promotes background batch card to main slot when top card action is triggered";
const T_HELPERS =
  "supports custom callable with checkmark and loader helper methods";
const T_CUSTOM_ICON =
  "supports custom icon and button option with balanced padding";
const T_BASELINE =
  "maintains the same baseline height and width when there is no button";
const T_BRIDGES =
  "bridges active import jobs into the unified top-center notification deck";
const T_AUTO_CLEARS =
  "auto-clears multiple toasts sequentially without freezing when 3 or more are shown";
const T_PERMANENT_STAYS =
  "lets newer toasts expire over a permanent toast, which stays";
const T_OVERFLOW =
  "keeps permanent toasts when the deck overflows, dropping the oldest timed ones";
const T_UPDATE_BUTTON =
  "adds a button to a toast updated by id, and the button closes it";
const T_PROFILE_CLICK =
  "opens profile on toast click without dismissing the notification";
const T_STACK_EXPIRY =
  "expires stacked toasts within the single toast duration of the newest top toast";

const ToastTester = () => {
  const { toast } = useToast();
  const emit = toast;
  const fireFirst = () =>
    emit(FIRST_TITLE, INFO, {
      action: { label: ACTION_1, onClick: vi.fn() },
      description: FIRST_DESC,
    });
  const fireSecond = () =>
    emit(SECOND_TITLE, SUCCESS, {
      action: { label: ACTION_2, onClick: vi.fn() },
      description: SECOND_DESC,
    });
  return (
    <div>
      <button data-testid="fire-toast-1" onClick={fireFirst}>
        Fire 1
      </button>
      <button data-testid="fire-toast-2" onClick={fireSecond}>
        Fire 2
      </button>
    </div>
  );
};

const withFakeTimers = async (run: () => Promise<void>) => {
  vi.useFakeTimers();
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
};

describe(SUITE, () => {
  let hostEl: HTMLDivElement;
  let renderRoot: RootHandle;

  beforeEach(() => {
    hostEl = document.createElement("div");
    document.body.appendChild(hostEl);
    renderRoot = createRoot(hostEl);
  });

  afterEach(async () => {
    await act(async () => {
      renderRoot.unmount();
    });
    hostEl.parentNode?.removeChild(hostEl);
  });

  const mountHost = async (content: ReactNode = <div>app</div>) => {
    await act(async () => {
      renderRoot.render(
        <Router>
          <Provider>{content}</Provider>
        </Router>,
      );
    });
  };

  const tick = (ms: number) => {
    vi.advanceTimersByTime(ms);
  };

  const advanceClock = async (ms: number) => {
    await act(async () => {
      tick(ms);
    });
  };

  const deckCards = () =>
    Array.from(hostEl.querySelectorAll<HTMLElement>(GRID_CARD));

  const topDeckCard = () => deckCards()[0] as HTMLElement;

  const buttonsInDeck = () =>
    Array.from(hostEl.querySelectorAll<HTMLButtonElement>(BUTTON));

  const buttonLabelled = (label: string) =>
    buttonsInDeck().find((button) => button.textContent === label);

  const renderedText = () => hostEl.textContent;

  it(T_SINGLE, async () => {
    await mountHost(<ToastTester />);

    await act(async () => {
      emitToast(PLAYING, INFO, { description: ARTIST_SONG });
    });

    expect(renderedText()).toContain(PLAYING);
    expect(renderedText()).toContain(ARTIST_SONG);
  });

  it(T_STACKS, async () => {
    await mountHost(<ToastTester />);

    const fire1 = hostEl.querySelector(FIRE_1_SELECTOR) as HTMLButtonElement;
    const fire2 = hostEl.querySelector(FIRE_2_SELECTOR) as HTMLButtonElement;

    await act(async () => {
      fire1.click();
    });

    await act(async () => {
      fire2.click();
    });

    const expectedTexts = [SECOND_TITLE, FIRST_TITLE, ACTION_1, ACTION_2];
    for (const expectedText of expectedTexts) {
      expect(renderedText()).toContain(expectedText);
    }

    const deck = deckCards();
    expect(deck.length).toBe(2);
    expect(deck[0]!.className).toContain(POINTER_AUTO);
    expect(deck[1]!.className).toContain(POINTER_NONE);
  });

  it(T_PROMOTES, async () => {
    const onDismissTop = vi.fn();

    await mountHost();

    await act(async () => {
      emitToast(FIRST_TITLE, INFO, { description: FIRST_DESC });
    });

    await act(async () => {
      emitToast(SECOND_TITLE, SUCCESS, {
        action: { label: DISMISS_TOP, onClick: onDismissTop },
        description: SECOND_DESC,
      });
    });

    const actionButton = buttonLabelled(DISMISS_TOP);
    expect(actionButton).toBeDefined();

    await act(async () => {
      actionButton?.click();
    });

    expect(onDismissTop).toHaveBeenCalledTimes(1);
    expect(renderedText()).toContain(FIRST_TITLE);
    expect(renderedText()).not.toContain(SECOND_TITLE);
  });

  it(T_HELPERS, async () => {
    await mountHost();

    await act(async () => {
      emitToast.checkmark(CHECK_TITLE);
    });
    expect(renderedText()).toContain(CHECK_TITLE);

    await act(async () => {
      emitToast.loader(LOADER_TITLE, { description: PROCESSING });
    });
    expect(renderedText()).toContain(LOADER_TITLE);
    expect(renderedText()).toContain(PROCESSING);
    expect(hostEl.querySelector(SPIN)).not.toBeNull();
  });

  it(T_CUSTOM_ICON, async () => {
    const onUndo = vi.fn();
    const iconNode = <span data-testid="my-icon">★</span>;

    await mountHost();

    await act(async () => {
      emitToast(CUSTOM_CARD, {
        button: { label: UNDO, onClick: onUndo },
        icon: iconNode,
      });
    });

    expect(hostEl.querySelector(ICON_SELECTOR)).not.toBeNull();
    const undoButton = buttonLabelled(UNDO);
    expect(undoButton).toBeDefined();

    const card = topDeckCard();
    for (const paddingClass of PADDING_CLASSES) {
      expect(card.className).toContain(paddingClass);
    }

    await act(async () => {
      undoButton?.click();
    });
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it(T_BASELINE, async () => {
    await mountHost();

    await act(async () => {
      emitToast(PLAIN);
    });

    const card = topDeckCard();
    expect(card.className).toContain(MIN_HEIGHT_CLASS);
    expect(card.style.minHeight).toBe(HEIGHT_PX);
  });

  it(T_BRIDGES, async () => {
    const importModule = await import("@/features/library/store/importStore");
    const importStore = importModule.useImportStore;

    await mountHost();

    const createdAt = new Date().toISOString();
    await act(async () => {
      importStore.setState({
        job: {
          createdAt,
          id: JOB_ID,
          requiresDecision: NOT_REQUIRED,
          result: JOB_RESULT,
          source: SPOTIFY_SOURCE,
          sourceUrl: SOURCE_URL,
          status: JOB_STATUS,
        },
      });
    });

    const jobCard = hostEl.querySelector(GRID_CARD);
    expect(jobCard).toBeDefined();
    expect(jobCard?.textContent).toContain(LOADED_COUNT);
    expect(jobCard?.textContent).toContain(TOTAL_COUNT);

    await act(async () => {
      importStore.getState().reset();
    });
  });

  it(T_AUTO_CLEARS, async () => {
    await withFakeTimers(async () => {
      await mountHost();

      await act(async () => {
        emitToast(TOAST_1, INFO, { duration: 1000 });
      });
      await act(async () => {
        tick(200);
        emitToast(TOAST_2, INFO, { duration: 1000 });
      });
      await act(async () => {
        tick(200);
        emitToast(TOAST_3, INFO, { duration: 1000 });
      });

      const initial = [TOAST_1, TOAST_2, TOAST_3];
      for (const title of initial) {
        expect(renderedText()).toContain(title);
      }

      await advanceClock(400);
      expect(renderedText()).not.toContain(TOAST_1);
      expect(renderedText()).toContain(TOAST_2);
      expect(renderedText()).toContain(TOAST_3);

      await advanceClock(350);
      expect(renderedText()).not.toContain(TOAST_2);
      expect(renderedText()).toContain(TOAST_3);

      await advanceClock(300);
      expect(renderedText()).not.toContain(TOAST_3);
    });
  });

  it(T_PERMANENT_STAYS, async () => {
    await withFakeTimers(async () => {
      await mountHost();

      await act(async () => {
        emitToast(STICKY, LOADER, { duration: 999999, id: STICKY_ID });
      });
      await act(async () => {
        emitToast(TRANSIENT, INFO, { duration: 1000 });
      });

      expect(renderedText()).toContain(STICKY);
      expect(renderedText()).toContain(TRANSIENT);

      await advanceClock(1050);

      expect(renderedText()).toContain(STICKY);
      expect(renderedText()).not.toContain(TRANSIENT);

      await advanceClock(60_000);

      expect(renderedText()).toContain(STICKY);
    });
  });

  it(T_OVERFLOW, async () => {
    await mountHost();

    // four permanent and four timed notes exceed the six-slot limit
    await act(async () => {
      for (let i = 1; i <= 4; i++) {
        emitToast(`Note ${i}`, { duration: PERSISTENT, id: `note-${i}` });
      }
      for (let i = 1; i <= 4; i++) {
        emitToast(`Timed ${i}`, INFO, { id: `timed-${i}` });
      }
    });
    await act(async () => {
      emitToast.dismiss(TIMED_3);
      emitToast.dismiss(TIMED_4);
    });
    // only the three newest notes stay visible
    expect(renderedText()).toContain(NOTE_4);
    expect(renderedText()).toContain(NOTE_2);
    expect(renderedText()).not.toContain(TIMED);
    await act(async () => {
      emitToast.dismiss(NOTE_4_ID);
    });
    expect(renderedText()).toContain(NOTE_1);
  });

  it(T_UPDATE_BUTTON, async () => {
    const onAccept = vi.fn();
    const onClosed = vi.fn();
    await mountHost();

    const options = {
      description: FRIEND_REQUEST,
      duration: PERSISTENT,
      id: NOTE_ID,
      onDismiss: onClosed,
    };
    await act(async () => {
      emitToast(KIRA, options);
    });
    expect(hostEl.querySelector(BUTTON)).toBeNull();

    await act(async () => {
      emitToast(KIRA, {
        ...options,
        action: { label: ACCEPT, onClick: onAccept },
      });
    });
    const acceptButton = hostEl.querySelector(BUTTON);
    expect(acceptButton?.textContent).toBe(ACCEPT);

    await act(async () => {
      acceptButton!.click();
    });
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(renderedText()).not.toContain(KIRA);
  });

  it(T_PROFILE_CLICK, async () => {
    const onProfile = vi.fn();
    const onClosed = vi.fn();
    await mountHost();

    await act(async () => {
      emitToast(ELDEN, {
        description: FRIEND_REQUEST,
        duration: PERSISTENT,
        id: PROFILE_NOTE_ID,
        onClick: onProfile,
        onDismiss: onClosed,
      });
    });

    const profileButton = hostEl.querySelector(BUTTON);
    expect(profileButton?.textContent).toContain(ELDEN);

    await act(async () => {
      profileButton!.click();
    });
    expect(onProfile).toHaveBeenCalledTimes(1);
    expect(onClosed).not.toHaveBeenCalled();
    expect(renderedText()).toContain(ELDEN);
  });

  it(T_STACK_EXPIRY, async () => {
    await withFakeTimers(async () => {
      await mountHost();

      await act(async () => {
        for (let n = 1; n <= 5; n += 1) {
          emitToast(`Toast ${n}`, INFO, { duration: 3000 });
        }
      });

      await act(async () => {
        tick(500);
        emitToast(TOAST_6, INFO, { duration: 3000 });
      });

      expect(renderedText()).toContain(TOAST_6);

      const expiring = [TOAST_1, TOAST_2, TOAST_3, TOAST_4, TOAST_5, TOAST_6];
      for (const expired of expiring) {
        await advanceClock(600);
        expect(renderedText()).not.toContain(expired);
      }
    });
  });
});
