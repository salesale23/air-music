/** `3:07`, or `1:02:09` past an hour */
export function formatClock(ms: number): string {
  const wholeSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const seconds = wholeSeconds % 60;

  if (hours > 0) {
    const paddedMinutes = String(minutes).padStart(2, "0");
    const paddedSeconds = String(seconds).padStart(2, "0");
    return `${hours}:${paddedMinutes}:${paddedSeconds}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
