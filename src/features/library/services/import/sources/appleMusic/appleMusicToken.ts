const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const WEB_ORIGIN = "https://music.apple.com";
const BROWSE_URL = `${WEB_ORIGIN}/us/browse`;
const SCRIPT_SOURCE = /src="([^"]+\.js)"/g;
const BUNDLE_HINTS = ["index~", "index-", "index.js"];
const TOKEN_ALIAS = /developerToken:\s*([a-zA-Z0-9_$]+)/;
const JWT_PREFIX = /eyJhbGciOiJ[a-zA-Z0-9_\-.]+/;

let sessionToken: { value: string; renewAt: number } | null = null;

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scriptPaths(html: string): string[] {
  return [...html.matchAll(SCRIPT_SOURCE)].map((found) => found[1]);
}

function isIndexBundle(path: string): boolean {
  return BUNDLE_HINTS.some((hint) => path.includes(hint));
}

function assignedStringLiteral(
  source: string,
  identifier: string,
): string | undefined {
  const name = escapeForRegExp(identifier);
  const declared = new RegExp(
    `(?:const|let|var|,|;)\\s*${name}\\s*=\\s*"([^"]+)"`,
  );
  const bare = new RegExp(`${name}\\s*=\\s*"([^"]+)"`);
  return declared.exec(source)?.[1] ?? bare.exec(source)?.[1];
}

/** Pulls the developer token out of Apple's minified web-player bundle. */
export function extractAppleMusicToken(jsText: string): string | undefined {
  const alias = TOKEN_ALIAS.exec(jsText)?.[1];
  const literal = alias ? assignedStringLiteral(jsText, alias) : undefined;
  return literal ?? JWT_PREFIX.exec(jsText)?.[0];
}

async function downloadText(
  url: string,
  errorText: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${errorText} (${response.status}).`);
  return response.text();
}

/** Returns a cached web-player token, scraping Apple's bundle when it is missing or stale. */
export async function getAppleMusicWebToken(
  forceRefresh = false,
  signal?: AbortSignal,
): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && sessionToken && now < sessionToken.renewAt) {
    return sessionToken.value;
  }

  const html = await downloadText(
    BROWSE_URL,
    "Failed to fetch Apple Music web player",
    signal,
  );
  const bundles = scriptPaths(html);
  const bundlePath = bundles.find(isIndexBundle) ?? bundles[0];
  if (!bundlePath) throw new Error("Apple Music web scripts not found.");

  const bundleUrl = bundlePath.startsWith("http")
    ? bundlePath
    : `${WEB_ORIGIN}${bundlePath}`;
  const jsText = await downloadText(
    bundleUrl,
    "Failed to fetch Apple Music script bundle",
    signal,
  );
  const token = extractAppleMusicToken(jsText);
  if (!token) {
    throw new Error(
      "Could not extract Apple Music developer token from web bundle.",
    );
  }
  sessionToken = { value: token, renewAt: now + TOKEN_TTL_MS };
  return token;
}
