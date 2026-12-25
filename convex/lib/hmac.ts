export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const EVENT_HEADER = "x-lendloop-event";
export const EVENT_ID_HEADER = "x-lendloop-event-id";
export const REPLAY_WINDOW_SECONDS = 300;

const HEX_64_RE = /^[0-9a-f]{64}$/i;
const INT_RE = /^\d+$/;
const encoder = new TextEncoder();

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function parseHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!HEX_64_RE.test(hex)) {
    return null;
  }
  const buffer = new ArrayBuffer(32);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function importHmacKey(
  secret: string,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

export async function signHmac(params: {
  secret: string;
  timestamp: string;
  rawBody: string;
}): Promise<string> {
  const key = await importHmacKey(params.secret, ["sign"]);
  const message = encoder.encode(`${params.timestamp}.${params.rawBody}`);
  const signature = await crypto.subtle.sign("HMAC", key, message);
  return toHex(new Uint8Array(signature));
}

export async function verifyHmacSignature(params: {
  secret: string;
  timestamp: string | null;
  rawBody: string;
  signatureHex: string | null;
  nowSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { secret, timestamp, rawBody, signatureHex } = params;
  if (!timestamp || !signatureHex) {
    return { ok: false, reason: "Missing signature or timestamp header" };
  }
  if (!INT_RE.test(timestamp)) {
    return { ok: false, reason: "Invalid timestamp format" };
  }
  const ts = Number.parseInt(timestamp, 10);
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > REPLAY_WINDOW_SECONDS) {
    return { ok: false, reason: "Timestamp outside replay window" };
  }

  const signatureBytes = parseHex(signatureHex);
  if (signatureBytes === null) {
    return { ok: false, reason: "Invalid signature format" };
  }

  const key = await importHmacKey(secret, ["verify"]);
  const message = encoder.encode(`${timestamp}.${rawBody}`);
  // crypto.subtle.verify performs a constant-time HMAC comparison.
  const valid = await crypto.subtle.verify("HMAC", key, signatureBytes, message);
  if (!valid) {
    return { ok: false, reason: "Signature mismatch" };
  }
  return { ok: true };
}
