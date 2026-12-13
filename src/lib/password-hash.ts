import bcrypt from "bcryptjs";

const PBKDF2_PREFIX = "pbkdf2_sha256";
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromBase64(str: string): Uint8Array {
  return new Uint8Array(Buffer.from(str, "base64"));
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt.buffer as ArrayBuffer,
      iterations,
    },
    keyMaterial,
    HASH_BITS
  );
  return new Uint8Array(derived);
}

/**
 * Hashes a password using native Web Crypto PBKDF2-SHA256.
 * Runs in native C++/BoringSSL on Cloudflare Workers (<1ms JS CPU time)
 * instead of pure-JS bcryptjs which can exceed Workers Free 10ms CPU limit.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(salt);
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

/**
 * Verifies a plaintext password against either the new Web Crypto PBKDF2 format
 * or legacy bcrypt hashes ($2a$/$2b$/$2y$) for seamless migration from Vercel.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!storedHash) return false;

  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split("$");
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) {
      return false;
    }
    try {
      const salt = fromBase64(parts[2]);
      const expected = fromBase64(parts[3]);
      const actual = await derivePbkdf2(password, salt, iterations);
      return timingSafeEqualBytes(actual, expected);
    } catch {
      return false;
    }
  }

  if (
    storedHash.startsWith("$2a$") ||
    storedHash.startsWith("$2b$") ||
    storedHash.startsWith("$2y$")
  ) {
    return bcrypt.compare(password, storedHash);
  }

  return false;
}

/**
 * Returns true if the stored hash uses a legacy format (e.g. bcrypt)
 * and should be transparently rehashed to PBKDF2-SHA256 on successful login.
 */
export function needsPasswordRehash(storedHash: string): boolean {
  return !storedHash.startsWith(`${PBKDF2_PREFIX}$`);
}
