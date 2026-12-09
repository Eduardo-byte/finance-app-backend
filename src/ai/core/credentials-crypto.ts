import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

const CIPHER_VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

function resolveEncryptionKey(): Buffer {
  const rawSecret = process.env.AI_CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!rawSecret || rawSecret.length < 16) {
    throw new Error(
      'Server encryption key AI_CREDENTIALS_ENCRYPTION_KEY is not configured.',
    );
  }
  return createHash('sha256').update(rawSecret, 'utf8').digest();
}

/**
 * Encrypts a user-supplied BYOK API key at rest using AES-256-GCM with a fresh
 * 96-bit random IV. Never logs or returns the plaintext key.
 */
export function encryptAiSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) {
    throw new Error('API key cannot be empty.');
  }

  const key = resolveEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(trimmed, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    CIPHER_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

/**
 * Decrypts a stored AES-256-GCM BYOK secret strictly inside memory for the
 * duration of an outbound provider request. Throws on malformed or tampered data.
 */
export function decryptAiSecret(encoded: string): string {
  const parts = (encoded ?? '').trim().split(':');
  if (parts.length !== 4 || parts[0] !== CIPHER_VERSION) {
    throw new Error('Stored credential payload has an unsupported format.');
  }

  const key = resolveEncryptionKey();
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('Stored credential metadata is invalid.');
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

/**
 * Produces a non-reversible masked preview (e.g. "sk-p••••4a9f") suitable for
 * UI display without ever revealing the full API key again after save.
 */
export function maskAiSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
