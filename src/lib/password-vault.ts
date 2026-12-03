import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getVaultKey(): Buffer {
  const secret =
    process.env.PASSWORD_VAULT_KEY ||
    process.env.TURSO_AUTH_TOKEN ||
    "tpedu-hvhuong-vault-key-v1";
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Encrypts a plaintext password with AES-256-GCM so superadmin can view account passwords
 * without storing plaintext passwords in the database.
 */
export function encryptPasswordForVault(plaintext: string): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts a vault-encrypted password string. Returns null if empty or invalid.
 */
export function decryptPasswordFromVault(payload: string | null | undefined): string | null {
  if (!payload || !payload.startsWith("v1:")) return null;
  const parts = payload.split(":");
  if (parts.length !== 4) return null;
  try {
    const key = getVaultKey();
    const iv = Buffer.from(parts[1], "base64");
    const tag = Buffer.from(parts[2], "base64");
    const ciphertext = Buffer.from(parts[3], "base64");
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
