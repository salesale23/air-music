/** Reads the expiry out of a signed (CloudFront) SoundCloud media URL. */

function decodePolicy(policy: string): unknown {
  const base64 = policy.replace(/-/g, "+").replace(/_/g, "=").replace(/~/g, "/");
  return JSON.parse(atob(base64));
}

function epochFromPolicy(policy: unknown): number | undefined {
  if (typeof policy !== "object" || policy === null || !("Statement" in policy)) return undefined;
  const statements = (policy as { Statement?: unknown }).Statement;
  if (!Array.isArray(statements)) return undefined;
  const statement = statements[0];
  if (typeof statement !== "object" || statement === null || !("Condition" in statement)) return undefined;
  const condition = (statement as { Condition?: unknown }).Condition;
  if (typeof condition !== "object" || condition === null || !("DateLessThan" in condition)) return undefined;
  const dateLessThan = (condition as { DateLessThan?: unknown }).DateLessThan;
  if (typeof dateLessThan !== "object" || dateLessThan === null || !("AWS:EpochTime" in dateLessThan)) return undefined;
  const epoch = (dateLessThan as Record<string, unknown>)["AWS:EpochTime"];
  return typeof epoch === "number" && epoch > 0 ? epoch : undefined;
}

export function signedUrlExpiry(url: string): Date | null {
  try {
    const parsed = new URL(url);
    const expiresParam = Number.parseInt(
      parsed.searchParams.get("Expires") ?? parsed.searchParams.get("expires") ?? "",
      10,
    );
    if (expiresParam > 0) return new Date(expiresParam * 1000);
    const policyParam = parsed.searchParams.get("Policy");
    const epoch = policyParam ? epochFromPolicy(decodePolicy(policyParam)) : undefined;
    return epoch ? new Date(epoch * 1000) : null;
  } catch {
    return null;
  }
}