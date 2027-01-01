import { useEffect, useRef } from "react";

const THUMB_MIN_PX = 36;
const TRACK_MIN_PX = 120;
const OVERFLOW_MIN_PX = 24;
const TOP_SLACK_PX = 2;
const NEAR_EDGE_PX = 28;
const FADE_DELAY_MS = 900;
const EDGE_GAP_PX = 4;
const BEND_RADIUS_PX = 12;
const BEND_SWEEP = (Math.PI * 5) / 18;
const BEND_TRIM_RATIO = 0.3;
const THIN_PX = 4;
const THICK_PX = 8;
const HIT_STROKE_PX = 22;
const WIDTH_EASE = 0.28;
const WIDTH_SNAP_PX = 0.05;
const STROKE_IDLE = "color-mix(in srgb, var(--text-primary) 26%, transparent)";
const STROKE_ACTIVE =
  "color-mix(in srgb, var(--text-primary) 40%, transparent)";
const STROKE_DRAG = "color-mix(in srgb, var(--text-primary) 50%, transparent)";

export const OVERLAY_SCROLLBAR_MIN_ITEMS = 50;

export function overlayScrollbar(count: number) {
  return count >= OVERLAY_SCROLLBAR_MIN_ITEMS
    ? { "data-overlay-scrollbar": "" }
    : {};
}

/**
 * A single scrollbar drawn as an SVG overlay that trails whichever marked scroll container
 * scrolled last (long lists only). It fades out after a short pause, thickens when the pointer
 * comes near the right edge, and can be dragged to scroll.
 */
export function OverlayScrollbar() {
  const svgRef = useRef<SVGSVGElement>(null);
  const barRef = useRef<SVGPathElement>(null);
  const hitRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const bar = barRef.current;
    const hit = hitRef.current;
    if (!svg || !bar || !hit) return;

    const lastScrollTop = new WeakMap<Element, number>();
    let tracked: Element | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollFrame = 0;
    let widthFrame = 0;
    let dragging = false;
    let hovering = false;
    let nearEdge = false;
    let strokeWidth = THIN_PX;
    let dragOrigin = { y: 0, scrollTop: 0, perPixel: 1 };
    let thumbLength = THUMB_MIN_PX;
    let trimLength = 0;

    const cancelFade = () => {
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = null;
    };

    const paintBar = () => {
      const el = tracked;
      if (!el) return;
      const overflow = el.scrollHeight - el.clientHeight;
      const rect = el.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;

      // the path runs down the right side of the container with rounded ends
      const center = EDGE_GAP_PX + strokeWidth / 2;
      const arc = BEND_RADIUS_PX;
      const lift = arc * Math.sin(BEND_SWEEP);
      const lean = arc * (1 - Math.cos(BEND_SWEEP));
      const bend = center + lift;
      const length = 2 * arc * BEND_SWEEP + Math.max(0, h - 2 * bend);
      const right = w - center;
      const d =
        `M ${right - lean} ${center} ` +
        `A ${arc} ${arc} 0 0 1 ${right} ${bend} ` +
        `L ${right} ${h - bend} ` +
        `A ${arc} ${arc} 0 0 1 ${right - lean} ${h - center}`;

      thumbLength = Math.max(
        THUMB_MIN_PX,
        (length * el.clientHeight) / el.scrollHeight,
      );
      trimLength = arc * BEND_SWEEP * BEND_TRIM_RATIO;
      const room = Math.max(1, length - thumbLength - 2 * trimLength);
      const progress =
        overflow > 0 ? Math.min(1, Math.max(0, el.scrollTop / overflow)) : 0;

      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      bar.setAttribute("d", d);
      hit.setAttribute("d", d);
      const offset = String(-(trimLength + progress * room));
      const dashes = `${thumbLength} ${length}`;
      for (const path of [bar, hit]) {
        path.style.strokeDasharray = dashes;
        path.style.strokeDashoffset = offset;
      }
      bar.style.strokeWidth = String(strokeWidth);
      svg.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
    };

    const wantsThick = () => dragging || hovering || nearEdge;

    const tweenWidth = () => {
      cancelAnimationFrame(widthFrame);
      const step = () => {
        const target = wantsThick() ? THICK_PX : THIN_PX;
        strokeWidth += (target - strokeWidth) * WIDTH_EASE;
        if (Math.abs(target - strokeWidth) < WIDTH_SNAP_PX)
          strokeWidth = target;
        paintBar();
        if (strokeWidth !== target) widthFrame = requestAnimationFrame(step);
      };
      step();
    };

    const refreshLook = () => {
      bar.style.stroke = dragging
        ? STROKE_DRAG
        : wantsThick()
          ? STROKE_ACTIVE
          : STROKE_IDLE;
      tweenWidth();
    };

    const hideBar = () => {
      svg.style.opacity = "0";
      hit.style.pointerEvents = "none";
    };

    const armFade = () => {
      cancelFade();
      if (wantsThick()) return;
      fadeTimer = setTimeout(hideBar, FADE_DELAY_MS);
    };

    const setNearEdge = (value: boolean) => {
      if (nearEdge === value) return;
      nearEdge = value;
      refreshLook();
      if (value) cancelFade();
      else armFade();
    };

    const revealFor = (el: Element) => {
      const overflow = el.scrollHeight - el.clientHeight;
      if (el.clientHeight < TRACK_MIN_PX || overflow < OVERFLOW_MIN_PX) {
        hideBar();
        return;
      }
      if (el.scrollTop < TOP_SLACK_PX && !dragging) {
        hideBar();
        return;
      }
      tracked = el;
      paintBar();
      svg.style.opacity = "1";
      hit.style.pointerEvents = "stroke";
      armFade();
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.hasAttribute("data-overlay-scrollbar")) return;
      const before = lastScrollTop.get(target) ?? 0;
      lastScrollTop.set(target, target.scrollTop);
      if (before === target.scrollTop) return;
      if (dragging && target !== tracked) return;
      cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(() => revealFor(target));
    };

    const handleDocPointerMove = (event: PointerEvent) => {
      if (dragging || hovering) return;
      const target = event.target;
      const el =
        target instanceof Element
          ? target.closest("[data-overlay-scrollbar]")
          : null;
      if (!el) {
        setNearEdge(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const withinZone =
        event.clientX >= rect.right - NEAR_EDGE_PX &&
        event.clientX <= rect.right;
      if (!withinZone) {
        setNearEdge(false);
        return;
      }
      lastScrollTop.set(el, el.scrollTop);
      revealFor(el);
      setNearEdge(svg.style.opacity === "1");
    };

    const beginDrag = (event: PointerEvent) => {
      if (!tracked || event.button !== 0) return;
      const overflow = tracked.scrollHeight - tracked.clientHeight;
      const room = Math.max(
        1,
        bar.getTotalLength() - thumbLength - 2 * trimLength,
      );
      event.preventDefault();
      dragging = true;
      dragOrigin = {
        y: event.clientY,
        scrollTop: tracked.scrollTop,
        perPixel: overflow / room,
      };
      hit.setPointerCapture(event.pointerId);
      refreshLook();
      cancelFade();
    };

    const moveDrag = (event: PointerEvent) => {
      if (!dragging || !tracked) return;
      tracked.scrollTop =
        dragOrigin.scrollTop +
        (event.clientY - dragOrigin.y) * dragOrigin.perPixel;
    };

    const finishDrag = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (hit.hasPointerCapture(event.pointerId)) {
        hit.releasePointerCapture(event.pointerId);
      }
      refreshLook();
      armFade();
    };

    const enterThumb = () => {
      hovering = true;
      refreshLook();
      cancelFade();
    };

    const leaveThumb = () => {
      hovering = false;
      refreshLook();
      armFade();
    };

    bar.style.stroke = STROKE_IDLE;
    document.addEventListener("scroll", handleScroll, true);
    document.addEventListener("pointermove", handleDocPointerMove, {
      passive: true,
    });
    hit.addEventListener("pointerdown", beginDrag);
    hit.addEventListener("pointermove", moveDrag);
    hit.addEventListener("pointerup", finishDrag);
    hit.addEventListener("pointercancel", finishDrag);
    hit.addEventListener("pointerenter", enterThumb);
    hit.addEventListener("pointerleave", leaveThumb);
    return () => {
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("pointermove", handleDocPointerMove);
      hit.removeEventListener("pointerdown", beginDrag);
      hit.removeEventListener("pointermove", moveDrag);
      hit.removeEventListener("pointerup", finishDrag);
      hit.removeEventListener("pointercancel", finishDrag);
      hit.removeEventListener("pointerenter", enterThumb);
      hit.removeEventListener("pointerleave", leaveThumb);
      cancelAnimationFrame(scrollFrame);
      cancelAnimationFrame(widthFrame);
      cancelFade();
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[2147483000] overflow-visible opacity-0 transition-opacity duration-300 ease-out"
      style={{ willChange: "transform, opacity" }}
    >
      <path
        ref={barRef}
        fill="none"
        strokeLinecap="round"
        className="transition-[stroke] duration-200 ease-out"
      />
      <path
        ref={hitRef}
        fill="none"
        stroke="transparent"
        strokeWidth={HIT_STROKE_PX}
        strokeLinecap="round"
        style={{ pointerEvents: "none" }}
      />
    </svg>
  );
}

export default OverlayScrollbar;
