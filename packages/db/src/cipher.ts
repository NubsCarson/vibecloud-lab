import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const CIPHER_PREFIX = "vc1";
const SALT_LABEL = "vibecloud:field-cipher:v1";

export interface OrgFieldCipher {
  encrypt(plaintext: string, purpose: string): string;
  decrypt(ciphertext: string, purpose: string): string;
}

function derivePurposeKey(masterKeyBytes: Buffer, purpose: string): Buffer {
  const derived = hkdfSync(
    "sha256",
    masterKeyBytes,
    Buffer.from(SALT_LABEL, "utf8"),
    Buffer.from(purpose, "utf8"),
    32,
  );
  return Buffer.from(derived);
}

export function createOrgFieldCipher(masterKey: string): OrgFieldCipher {
  const trimmed = masterKey.trim();
  if (trimmed.length < 16) {
    throw new Error("Master encryption key must be at least 16 characters");
  }
  const masterKeyBytes = Buffer.from(trimmed, "utf8");

  return {
    encrypt(plaintext: string, purpose: string): string {
      const key = derivePurposeKey(masterKeyBytes, purpose);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(purpose, "utf8"));
      const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [
        CIPHER_PREFIX,
        iv.toString("base64url"),
        tag.toString("base64url"),
        encrypted.toString("base64url"),
      ].join(":");
    },
    decrypt(ciphertext: string, purpose: string): string {
      const parts = ciphertext.split(":");
      if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) {
        throw new Error("Invalid encrypted field envelope");
      }
      const iv = Buffer.from(parts[1] ?? "", "base64url");
      const tag = Buffer.from(parts[2] ?? "", "base64url");
      const payload = Buffer.from(parts[3] ?? "", "base64url");
      const key = derivePurposeKey(masterKeyBytes, purpose);
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(Buffer.from(purpose, "utf8"));
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(payload), decipher.final()]);
      return decrypted.toString("utf8");
    },
  };
}
