/**
 * Vertical edge-fade mask for a scroll container: the top and bottom edges
 * turn transparent while there is more content to scroll to in that direction.
 * `threshold` is how many pixels from an edge the fade appears, `fade` is the
 * fade size as a percentage of the box.
 */
export function scrollFadeMask(
  el: Pick<HTMLElement, "scrollTop" | "clientHeight" | "scrollHeight">,
  threshold: number,
  fade: number,
): string {
  const { scrollTop, clientHeight, scrollHeight } = el;
  const showTop = scrollTop > threshold;
  const showBottom = scrollTop + clientHeight < scrollHeight - threshold;
  const edge = `${fade}%`;
  const far = `${100 - fade}%`;

  let stops = "";
  if (showTop) stops += `transparent 0%, black ${edge}, `;
  else stops += `black 0%, black ${edge}, `;
  if (showBottom) stops += `black ${far}, transparent 100%`;
  else stops += `black ${far}, black 100%`;

  return `linear-gradient(to bottom, ${stops})`;
}
