// Pattern for urls that already carry an http or https scheme.
const HTTP_URL_PATTERN = /^https?:\/\//i;
const DEFAULT_SCHEME_PREFIX = `https://`;

export function normalizeImportUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (HTTP_URL_PATTERN.test(trimmed)) return trimmed;
  return `${DEFAULT_SCHEME_PREFIX}${trimmed}`;
}
