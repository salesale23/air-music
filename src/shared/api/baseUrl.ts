export const DEFAULT_PRIMARY_API = "http://localhost:3000";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** hostname of a URL, or null when it cannot be parsed */
function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function isSecureBaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return true;
    return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveApiBaseUrl(envUrl: string | undefined): string {
  const candidate = envUrl?.trim().replace(/\/+$/, "");
  return candidate && isSecureBaseUrl(candidate)
    ? candidate
    : DEFAULT_PRIMARY_API;
}

function configuredBaseUrl(): string {
  return resolveApiBaseUrl(import.meta.env.VITE_API_URL as string | undefined);
}

const baseUrl = configuredBaseUrl();

export function getApiBaseUrl(): string {
  return baseUrl;
}

/** True when Air is running against a loopback (local) backend or none at all:
 * in that mode the built-in local library is the source of truth, so a missing
 * localhost:3000 must never be reported as a server outage. */
export function isLocalOnlyBaseUrl(url: string = baseUrl): boolean {
  const host = hostnameOf(url);
  return host === null || LOOPBACK_HOSTS.has(host);
}
