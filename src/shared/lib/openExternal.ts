/**
 * Opens an external link in the user's default browser.
 *
 * The Tauri WebView ignores window.open(..., "_blank"), so native builds go
 * through the bridge (app:open-external -> tauri-plugin-opener). Browsers and
 * tests without the bridge keep the regular window.open behaviour.
 */
export function openExternalUrl(url: string): void {
  const target = url.trim();
  if (!target || typeof window === "undefined") return;
  const bridge = window.airElectron;
  if (bridge?.openExternal) {
    void bridge.openExternal(target).catch((error: unknown) => {
      console.warn("[air] could not open external link:", error);
    });
    return;
  }
  window.open(target, "_blank", "noopener,noreferrer");
}
