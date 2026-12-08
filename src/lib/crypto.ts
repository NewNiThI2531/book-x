/**
 * Client-side Web Crypto API password hashing (PBKDF2-HMAC-SHA256 with 16-byte random salt)
 * Used exclusively in LocalStorage Demo Mode when DATABASE_URL is not configured.
 */

const PBKDF2_ITERATIONS = 100_000;
const KEY_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(password: string, saltBytes: Uint8Array): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const saltBuffer = new Uint8Array(saltBytes).buffer;
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    KEY_BITS
  );

  return new Uint8Array(derivedBits);
}

export async function hashPasswordClient(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const hashBytes = await derivePbkdf2(password, saltBytes);
  return `${bytesToHex(saltBytes)}:${bytesToHex(hashBytes)}`;
}

export async function verifyPasswordClient(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;

  const saltBytes = hexToBytes(saltHex);
  const expectedBytes = hexToBytes(hashHex);
  if (saltBytes.length === 0 || expectedBytes.length === 0) return false;

  const actualBytes = await derivePbkdf2(password, saltBytes);
  return timingSafeEqualBytes(expectedBytes, actualBytes);
}
