import pkg from "../../../package.json";

// Version reported when the build does not inject one and the manifest is empty.
const FALLBACK_VERSION = "1.2.10";

function resolveAppVersion(): string {
  if (typeof __APP_VERSION__ !== "undefined") return __APP_VERSION__;
  return pkg.version || FALLBACK_VERSION;
}

export const APP_VERSION: string = resolveAppVersion();
