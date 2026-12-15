/**
 * Isomorphic Hybrid Envelope Encryption (RSA-OAEP SHA-256 + AES-256-GCM)
 * using the standard Web Crypto API (works in Cloudflare Workers, Node.js 18+, and Browsers).
 *
 * Security model:
 * - Server ONLY ever holds the RSA Public Key (EXAM_ARCHIVE_PUBLIC_KEY).
 * - Each archived .docx is encrypted with a fresh random 256-bit AES-GCM key + 96-bit IV.
 * - That AES key is encrypted with the RSA Public Key.
 * - Only the holder of the offline RSA Private Key can unwrap the AES key and decrypt the file.
 */

export const ARCHIVE_ALGORITHM = "RSA-OAEP-256+AES-256-GCM";

export interface EncryptedArchiveEnvelope {
  algorithm: string;
  keyFingerprint: string;
  sha256: string;
  encryptedKeyB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface GeneratedArchiveKeypair {
  publicKeyPem: string;
  privateKeyPem: string;
  publicKeyEnvValue: string;
  fingerprint: string;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) không khả dụng trong môi trường này.");
  }
  return subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(cleaned, "base64"));
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await getSubtle().digest("SHA-256", toArrayBuffer(bytes));
  return bytesToHex(new Uint8Array(digest));
}

function formatPem(label: string, derBytes: Uint8Array): string {
  const b64 = bytesToBase64(derBytes);
  const lines = b64.match(/.{1,64}/g) || [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

/**
 * Normalizes a PEM string (or raw base64 SPKI/PKCS8) from an environment variable or uploaded file.
 * Handles escaped `\n`, surrounding quotes, and CRLF line endings.
 */
function extractDerFromPem(input: string, expectedHeaders: string[]): Uint8Array {
  let text = input.trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim();
  }
  text = text.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n");

  for (const header of expectedHeaders) {
    const beginMarker = `-----BEGIN ${header}-----`;
    const endMarker = `-----END ${header}-----`;
    const startIdx = text.indexOf(beginMarker);
    const endIdx = text.indexOf(endMarker);
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const body = text.slice(startIdx + beginMarker.length, endIdx);
      return base64ToBytes(body);
    }
  }

  // Allow raw base64 DER without PEM headers (handy for single-line env vars)
  if (!text.includes("-----BEGIN")) {
    return base64ToBytes(text);
  }

  throw new Error(
    `Định dạng khoá không hợp lệ (cần ${expectedHeaders.join(" hoặc ")}).`
  );
}

export async function importArchivePublicKey(
  publicKeyInput: string
): Promise<{ key: CryptoKey; fingerprint: string }> {
  const der = extractDerFromPem(publicKeyInput, ["PUBLIC KEY"]);
  const key = await getSubtle().importKey(
    "spki",
    toArrayBuffer(der),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );
  const fullHash = await sha256Hex(der);
  return { key, fingerprint: fullHash.slice(0, 16).toUpperCase() };
}

export async function importArchivePrivateKey(
  privateKeyPem: string
): Promise<{ key: CryptoKey; fingerprint: string }> {
  const der = extractDerFromPem(privateKeyPem, ["PRIVATE KEY"]);
  const subtle = getSubtle();
  const key = await subtle.importKey(
    "pkcs8",
    toArrayBuffer(der),
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["decrypt"]
  );

  // Derive matching SPKI public key fingerprint from JWK so UI can verify key match
  let fingerprint = "";
  try {
    const jwk = await subtle.exportKey("jwk", key);
    if (jwk.n && jwk.e) {
      const pubKey = await subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RSA-OAEP-256", ext: true },
        { name: "RSA-OAEP", hash: "SHA-256" },
        true,
        ["encrypt"]
      );
      const spki = new Uint8Array(await subtle.exportKey("spki", pubKey));
      fingerprint = (await sha256Hex(spki)).slice(0, 16).toUpperCase();
    }
  } catch {
    fingerprint = "";
  }

  return { key, fingerprint };
}

/**
 * Encrypts plaintext bytes using a fresh random AES-256-GCM key wrapped by the RSA-OAEP public key.
 */
export async function encryptForArchive(
  plaintext: Uint8Array,
  publicKeyInput: string
): Promise<EncryptedArchiveEnvelope> {
  const subtle = getSubtle();
  const { key: rsaPublicKey, fingerprint } = await importArchivePublicKey(publicKeyInput);

  // 1. Compute SHA-256 of plaintext for integrity verification on decrypt
  const sha256 = await sha256Hex(plaintext);

  // 2. Generate ephemeral 256-bit AES-GCM key + 96-bit random IV
  const aesKey = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));

  // 3. Encrypt payload with AES-256-GCM
  const ciphertextBuf = await subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    aesKey,
    toArrayBuffer(plaintext)
  );

  // 4. Export raw AES key and wrap with RSA-OAEP SHA-256 public key
  const rawAesKey = new Uint8Array(await subtle.exportKey("raw", aesKey));
  const encryptedKeyBuf = await subtle.encrypt(
    { name: "RSA-OAEP" },
    rsaPublicKey,
    toArrayBuffer(rawAesKey)
  );

  return {
    algorithm: ARCHIVE_ALGORITHM,
    keyFingerprint: fingerprint,
    sha256,
    encryptedKeyB64: bytesToBase64(new Uint8Array(encryptedKeyBuf)),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(ciphertextBuf)),
  };
}

/**
 * Decrypts an archive envelope client-side using the owner's RSA Private Key.
 * Verifies SHA-256 integrity if `expectedSha256` is provided.
 */
export async function decryptArchiveEnvelope(
  envelope: {
    encryptedKeyB64: string;
    ivB64: string;
    ciphertextB64: string;
    sha256?: string;
  },
  privateKey: CryptoKey
): Promise<Uint8Array> {
  const subtle = getSubtle();
  const encryptedKey = base64ToBytes(envelope.encryptedKeyB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);

  // 1. Unwrap ephemeral AES-256 key using RSA Private Key
  const rawAesKeyBuf = await subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    toArrayBuffer(encryptedKey)
  );

  // 2. Import AES-GCM key & decrypt file bytes
  const aesKey = await subtle.importKey(
    "raw",
    rawAesKeyBuf,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  const plaintextBuf = await subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    aesKey,
    toArrayBuffer(ciphertext)
  );
  const plaintext = new Uint8Array(plaintextBuf);

  // 3. Verify integrity hash
  if (envelope.sha256) {
    const actualHash = await sha256Hex(plaintext);
    if (actualHash !== envelope.sha256) {
      throw new Error("Kiểm tra toàn vẹn SHA-256 thất bại — dữ liệu có thể bị hỏng.");
    }
  }

  return plaintext;
}

/**
 * Generates a fresh 4096-bit RSA-OAEP (SHA-256) keypair entirely client-side in the browser.
 * The private key PEM is downloaded directly to the admin's device and never sent to the server.
 */
export async function generateArchiveKeypair(): Promise<GeneratedArchiveKeypair> {
  const subtle = getSubtle();
  const pair = await subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 4096,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"]
  );

  const spki = new Uint8Array(await subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey));

  const publicKeyPem = formatPem("PUBLIC KEY", spki);
  const privateKeyPem = formatPem("PRIVATE KEY", pkcs8);
  const fingerprint = (await sha256Hex(spki)).slice(0, 16).toUpperCase();

  // Single-line base64 SPKI is easiest & safest to paste into Cloudflare Secrets / .env.local
  const publicKeyEnvValue = bytesToBase64(spki);

  return {
    publicKeyPem,
    privateKeyPem,
    publicKeyEnvValue,
    fingerprint,
  };
}
