const PBKDF2_PREFIX = "pbkdf2_sha256";
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_DERIVED_BITS = 256;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim();
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return null;
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.trim();
  if (!clean || !/^[A-Za-z0-9_-]+$/.test(clean)) {
    return null;
  }
  const padded = clean.replaceAll("-", "+").replaceAll("_", "/").padEnd(
    clean.length + ((4 - (clean.length % 4)) % 4),
    "=",
  );
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function generateRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const raw = typeof input === "string" ? encoder.encode(input) : input;
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return bytesToHex(new Uint8Array(digest));
}

export function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.byteLength; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltCopy,
      iterations,
    },
    keyMaterial,
    PBKDF2_DERIVED_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashPasswordPbkdf2(password: string): Promise<string> {
  const salt = new Uint8Array(PBKDF2_SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${String(PBKDF2_ITERATIONS)}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPasswordPbkdf2(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== PBKDF2_PREFIX) {
    return false;
  }
  const iterations = Number.parseInt(parts[1] ?? "", 10);
  if (!Number.isInteger(iterations) || iterations < 1_000 || iterations > 500_000) {
    return false;
  }
  const salt = hexToBytes(parts[2] ?? "");
  const expected = hexToBytes(parts[3] ?? "");
  if (!salt || !expected) {
    return false;
  }
  const actual = await derivePbkdf2Bits(password, salt, iterations);
  return constantTimeEqual(actual, expected);
}

async function importHmacKey(signingKeyHex: string): Promise<CryptoKey> {
  const keyBytes = hexToBytes(signingKeyHex) ?? encoder.encode(signingKeyHex);
  const copy = new Uint8Array(keyBytes.byteLength);
  copy.set(keyBytes);
  return await crypto.subtle.importKey(
    "raw",
    copy,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export async function signHs256Jwt(
  payload: Readonly<Record<string, unknown>>,
  signingKeyHex: string,
): Promise<string> {
  const headerPart = bytesToBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payloadPart = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerPart}.${payloadPart}`;
  const key = await importHmacKey(signingKeyHex);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  return `${signingInput}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export async function verifyHs256Jwt<T extends Record<string, unknown>>(
  token: string,
  signingKeyHex: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<T | null> {
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    return null;
  }
  const headerPart = parts[0] ?? "";
  const payloadPart = parts[1] ?? "";
  const sigPart = parts[2] ?? "";
  const providedSig = base64UrlToBytes(sigPart);
  if (!providedSig) {
    return null;
  }
  const key = await importHmacKey(signingKeyHex);
  const expectedSig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(`${headerPart}.${payloadPart}`)),
  );
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return null;
  }
  const payloadBytes = base64UrlToBytes(payloadPart);
  if (!payloadBytes) {
    return null;
  }
  try {
    const parsed = JSON.parse(decoder.decode(payloadBytes)) as T;
    const exp = typeof parsed.exp === "number" ? parsed.exp : null;
    if (exp !== null && exp <= nowSeconds) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
