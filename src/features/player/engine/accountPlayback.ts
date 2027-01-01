// Signed-in TV audio relies on students SABR endpoints whose CORS breaks in
// one shipped app build, so probe the version once and remember the answer.
const BROKEN_SABR_CORS_APP_VERSIONS = new Set(["0.2.11"]);
let cachedProbe: Promise<boolean> | null = null;

async function probeAccountPlayback(): Promise<boolean> {
  const version = await (window.airElectron?.getAppVersion() ??
    Promise.resolve(""));
  return !BROKEN_SABR_CORS_APP_VERSIONS.has(version);
}

export function appAllowsAccountPlayback(): Promise<boolean> {
  cachedProbe ??= probeAccountPlayback().catch(() => true);
  return cachedProbe;
}
