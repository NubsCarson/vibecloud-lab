export interface WebAuthnChallengeRecord {
  readonly challenge: string;
  readonly userId: string | null;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export interface WebAuthnChallengeStore {
  issue(userId?: string | null, now?: number): WebAuthnChallengeRecord;
  consume(challenge: string, now?: number): WebAuthnChallengeRecord | null;
}

export interface WebAuthnAssertionVerifyInput {
  readonly clientDataJSON: string;
  readonly authenticatorData: string;
  readonly signature: string;
  readonly publicKeyB64: string;
  readonly expectedChallenge: string;
  readonly expectedOrigins: readonly string[];
  readonly expectedRpId: string;
  readonly previousSignCount: number;
}

export type WebAuthnVerifyErrorCode =
  | "INVALID_CLIENT_DATA"
  | "CHALLENGE_MISMATCH"
  | "ORIGIN_MISMATCH"
  | "INVALID_AUTH_DATA"
  | "RP_ID_MISMATCH"
  | "USER_PRESENCE_REQUIRED"
  | "SIGN_COUNT_REPLAY"
  | "INVALID_PUBLIC_KEY"
  | "INVALID_SIGNATURE";

export interface WebAuthnVerifyOutcome {
  readonly verified: boolean;
  readonly nextSignCount?: number;
  readonly flags?: number;
  readonly code?: WebAuthnVerifyErrorCode;
  readonly error?: string;
}

interface ParsedClientData {
  readonly type?: unknown;
  readonly challenge?: unknown;
  readonly origin?: unknown;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.trim().replaceAll("-", "+").replaceAll("_", "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = `${normalized}${"=".repeat(padLen)}`;
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function createWebAuthnChallengeStore(ttlMs = 300_000): WebAuthnChallengeStore {
  const pending = new Map<string, WebAuthnChallengeRecord>();

  const prune = (now: number): void => {
    for (const [key, entry] of pending.entries()) {
      if (now >= entry.expiresAt) {
        pending.delete(key);
      }
    }
  };

  return {
    issue(userId = null, now = Date.now()): WebAuthnChallengeRecord {
      prune(now);
      const random = new Uint8Array(32);
      globalThis.crypto.getRandomValues(random);
      const record: WebAuthnChallengeRecord = {
        challenge: bytesToBase64Url(random),
        userId,
        createdAt: now,
        expiresAt: now + ttlMs,
      };
      pending.set(record.challenge, record);
      return record;
    },
    consume(challenge: string, now = Date.now()): WebAuthnChallengeRecord | null {
      prune(now);
      const record = pending.get(challenge);
      if (!record) {
        return null;
      }
      pending.delete(challenge);
      if (now >= record.expiresAt) {
        return null;
      }
      return record;
    },
  };
}

function normalizeP256Scalar(raw: Uint8Array): Uint8Array | null {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0) {
    start += 1;
  }
  const trimmed = raw.subarray(start);
  if (trimmed.length > 32) {
    return null;
  }
  const out = new Uint8Array(32);
  out.set(trimmed, 32 - trimmed.length);
  return out;
}

export function derSignatureToP1363(signature: Uint8Array): Uint8Array | null {
  if (signature.length === 64) {
    return signature;
  }
  if (signature.length < 8 || signature[0] !== 0x30) {
    return null;
  }
  let offset = 2;
  if ((signature[1] ?? 0) & 0x80) {
    const lenBytes = (signature[1] ?? 0) & 0x7f;
    offset = 2 + lenBytes;
  }
  if (signature[offset] !== 0x02) {
    return null;
  }
  const rLen = signature[offset + 1] ?? 0;
  const rStart = offset + 2;
  const rEnd = rStart + rLen;
  if (rEnd >= signature.length || signature[rEnd] !== 0x02) {
    return null;
  }
  const sLen = signature[rEnd + 1] ?? 0;
  const sStart = rEnd + 2;
  const sEnd = sStart + sLen;
  if (sEnd > signature.length) {
    return null;
  }
  const r = normalizeP256Scalar(signature.subarray(rStart, rEnd));
  const s = normalizeP256Scalar(signature.subarray(sStart, sEnd));
  if (!r || !s) {
    return null;
  }
  const out = new Uint8Array(64);
  out.set(r, 0);
  out.set(s, 32);
  return out;
}

export async function importP256PublicKey(publicKeyB64: string): Promise<CryptoKey> {
  const bytes = base64UrlToBytes(publicKeyB64);
  const text = new TextDecoder().decode(bytes);
  if (text.trim().startsWith("{")) {
    const jwk = JSON.parse(text) as JsonWebKey;
    return await globalThis.crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
  }
  if (bytes.length === 65 && bytes[0] === 0x04) {
    return await globalThis.crypto.subtle.importKey(
      "raw",
      toArrayBuffer(bytes),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
  }
  return await globalThis.crypto.subtle.importKey(
    "spki",
    toArrayBuffer(bytes),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
}

export async function verifyWebAuthnAssertion(
  input: WebAuthnAssertionVerifyInput,
): Promise<WebAuthnVerifyOutcome> {
  let clientDataBytes: Uint8Array;
  let clientData: ParsedClientData;
  try {
    clientDataBytes = base64UrlToBytes(input.clientDataJSON);
    clientData = JSON.parse(new TextDecoder().decode(clientDataBytes)) as ParsedClientData;
  } catch {
    return {
      verified: false,
      code: "INVALID_CLIENT_DATA",
      error: "Malformed WebAuthn clientDataJSON payload.",
    };
  }

  if (clientData.type !== "webauthn.get") {
    return {
      verified: false,
      code: "INVALID_CLIENT_DATA",
      error: "WebAuthn clientDataJSON type must be webauthn.get.",
    };
  }
  if (clientData.challenge !== input.expectedChallenge) {
    return {
      verified: false,
      code: "CHALLENGE_MISMATCH",
      error: "WebAuthn challenge does not match expected single-use challenge.",
    };
  }
  if (
    typeof clientData.origin !== "string" ||
    !input.expectedOrigins.includes(clientData.origin)
  ) {
    return {
      verified: false,
      code: "ORIGIN_MISMATCH",
      error: "WebAuthn origin is not permitted for this relying party.",
    };
  }

  let authDataBytes: Uint8Array;
  try {
    authDataBytes = base64UrlToBytes(input.authenticatorData);
  } catch {
    return {
      verified: false,
      code: "INVALID_AUTH_DATA",
      error: "Malformed WebAuthn authenticatorData payload.",
    };
  }
  if (authDataBytes.length < 37) {
    return {
      verified: false,
      code: "INVALID_AUTH_DATA",
      error: "WebAuthn authenticatorData must be at least 37 bytes.",
    };
  }

  const expectedRpHash = new Uint8Array(
    await globalThis.crypto.subtle.digest(
      "SHA-256",
      toArrayBuffer(new TextEncoder().encode(input.expectedRpId)),
    ),
  );
  const rpIdHash = authDataBytes.subarray(0, 32);
  if (!constantTimeEqual(rpIdHash, expectedRpHash)) {
    return {
      verified: false,
      code: "RP_ID_MISMATCH",
      error: "WebAuthn rpIdHash does not match relying party ID.",
    };
  }

  const flags = authDataBytes[32] ?? 0;
  if ((flags & 0x01) === 0) {
    return {
      verified: false,
      code: "USER_PRESENCE_REQUIRED",
      error: "WebAuthn user presence (UP) flag must be set.",
    };
  }

  const signCountView = new DataView(
    authDataBytes.buffer,
    authDataBytes.byteOffset + 33,
    4,
  );
  const signCount = signCountView.getUint32(0, false);
  if ((input.previousSignCount > 0 || signCount > 0) && signCount <= input.previousSignCount) {
    return {
      verified: false,
      code: "SIGN_COUNT_REPLAY",
      error: "WebAuthn authenticator signCount did not advance monotonically.",
    };
  }

  let cryptoKey: CryptoKey;
  try {
    cryptoKey = await importP256PublicKey(input.publicKeyB64);
  } catch {
    return {
      verified: false,
      code: "INVALID_PUBLIC_KEY",
      error: "Stored passkey public key is not a supported ES256 P-256 key.",
    };
  }

  let sigBytes: Uint8Array;
  try {
    sigBytes = base64UrlToBytes(input.signature);
  } catch {
    return {
      verified: false,
      code: "INVALID_SIGNATURE",
      error: "Malformed WebAuthn signature encoding.",
    };
  }
  const p1363Sig = derSignatureToP1363(sigBytes);
  if (!p1363Sig) {
    return {
      verified: false,
      code: "INVALID_SIGNATURE",
      error: "Unsupported WebAuthn ECDSA signature structure.",
    };
  }

  const clientDataHash = new Uint8Array(
    await globalThis.crypto.subtle.digest("SHA-256", toArrayBuffer(clientDataBytes)),
  );
  const signedPayload = new Uint8Array(authDataBytes.length + clientDataHash.length);
  signedPayload.set(authDataBytes, 0);
  signedPayload.set(clientDataHash, authDataBytes.length);

  const verified = await globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    cryptoKey,
    toArrayBuffer(p1363Sig),
    toArrayBuffer(signedPayload),
  );
  if (!verified) {
    return {
      verified: false,
      code: "INVALID_SIGNATURE",
      error: "WebAuthn ES256 signature verification failed.",
    };
  }

  return {
    verified: true,
    nextSignCount: signCount,
    flags,
  };
}
