// Secret scrambling constants and HMAC/OTP parameters for Spotify TOTP codes.
const XOR_MODULUS = 33;
const XOR_OFFSET = 9;
const COUNTER_BYTES = 8;
const COUNTER_WINDOW_SEC = 30;
const MS_PER_SECOND = 1000;
const KEY_FORMAT = "raw";
const HMAC_ALGORITHM = "HMAC";
const KEY_HASH = "SHA-1";
const SIGN_USAGE = "sign";
const OFFSET_MASK = 0xf;
const TOP_BYTE_MASK = 0x7f;
const BYTE_MASK = 0xff;
const CODE_MODULUS = 1_000_000;
const CODE_LENGTH = 6;
const CODE_PAD = "0";

export function spotifySecretBytes(secret: string): Uint8Array<ArrayBuffer> {
  const mixed = secret
    .split("")
    .map(
      (char, index) =>
        char.charCodeAt(0) ^ ((index % XOR_MODULUS) + XOR_OFFSET),
    );
  const encoded = new TextEncoder().encode(mixed.join(""));
  const bytes = new Uint8Array(new ArrayBuffer(encoded.length));
  bytes.set(encoded);
  return bytes;
}

function counterBytes(timeMs: number): ArrayBuffer {
  const buffer = new ArrayBuffer(COUNTER_BYTES);
  const view = new DataView(buffer);
  const counter = Math.floor(timeMs / MS_PER_SECOND / COUNTER_WINDOW_SEC);
  view.setBigInt64(0, BigInt(counter));
  return buffer;
}

export async function generateTotp(
  secret: Uint8Array<ArrayBuffer>,
  timeMs: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    KEY_FORMAT,
    secret,
    { name: HMAC_ALGORITHM, hash: KEY_HASH },
    false,
    [SIGN_USAGE],
  );
  const hmac = new Uint8Array(
    await crypto.subtle.sign(HMAC_ALGORITHM, key, counterBytes(timeMs)),
  );
  const offset = hmac[hmac.length - 1] & OFFSET_MASK;
  const code =
    ((hmac[offset] & TOP_BYTE_MASK) << 24) |
    ((hmac[offset + 1] & BYTE_MASK) << 16) |
    ((hmac[offset + 2] & BYTE_MASK) << 8) |
    (hmac[offset + 3] & BYTE_MASK);
  return (code % CODE_MODULUS).toString().padStart(CODE_LENGTH, CODE_PAD);
}
