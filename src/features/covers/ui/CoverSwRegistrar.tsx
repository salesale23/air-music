import { useEffect } from "react";

function unregisterServiceWorkers(): void {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      void registration.unregister();
    }
  });
}

export function CoverSwRegistrar() {
  useEffect(() => {
    const serviceWorkers =
      typeof navigator === "undefined" ? undefined : navigator.serviceWorker;
    if (!serviceWorkers) return;

    const runningInElectron =
      window.location.protocol === "file:" ||
      typeof window.airElectron !== "undefined";
    if (runningInElectron) {
      unregisterServiceWorkers();
      return;
    }

    serviceWorkers.register("/cover-sw.js", { scope: "/" }).catch(() => {
      // SW registration failure is non-fatal — images still load, just uncached.
    });
  }, []);

  return null;
}
