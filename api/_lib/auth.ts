import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { ensureSchema, getSql } from './db.js';

export const SESSION_COOKIE_NAME = 'bookx_session';
export const MFA_PENDING_COOKIE_NAME = 'bookx_mfa_pending';
export const MFA_SETUP_COOKIE_NAME = 'bookx_mfa_setup';

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const PENDING_TTL_SECONDS = 60 * 10; // 10 minutes
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

function scryptAsync(value: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(value, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Hash a password/secret using crypto.scrypt with a unique random 16-byte salt.
 * Format: "<32-char-hex-salt>:<128-char-hex-hash>"
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await scryptAsync(password, salt);
  return `${salt}:${derivedKey.toString('hex')}`;
}

/**
 * Verify a password against a stored "salt:hash" string using crypto.timingSafeEqual.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = await scryptAsync(password, salt);

  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET environment variable must be set (min 16 chars) in production');
  }
  return 'bookx-local-dev-secret-change-in-production-32bytes';
}

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(getAuthSecret(), 'utf8').digest();
}

/**
 * Encrypt sensitive data (e.g., TOTP secret) at rest using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt AES-256-GCM ciphertext produced by encryptSecret().
 */
export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

// --- RFC 6238 TOTP Helpers ---

export async function generateTotpSetup(): Promise<{
  secretBase32: string;
  otpauthUri: string;
  qrDataUrl: string;
}> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'BookX',
    label: 'BookX Ledger',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: {
      dark: '#121212',
      light: '#F5F5F7',
    },
  });
  return {
    secretBase32: secret.base32,
    otpauthUri,
    qrDataUrl,
  };
}

export function verifyTotpCode(secretBase32: string, rawCode: string): boolean {
  const cleaned = rawCode.replace(/\s|-/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;

  const totp = new OTPAuth.TOTP({
    issuer: 'BookX',
    label: 'BookX Ledger',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });

  // 30-second window with +-1 step tolerance
  return totp.validate({ token: cleaned, window: 1 }) !== null;
}

const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomBackupCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export async function generateBackupCodes(count = 8): Promise<{
  plainCodes: string[];
  hashedCodes: string[];
}> {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = randomBackupCode();
    plainCodes.push(code);
    hashedCodes.push(await hashPassword(code.replace(/-/g, '').toUpperCase()));
  }
  return { plainCodes, hashedCodes };
}

export async function consumeBackupCode(
  inputCode: string,
  hashedCodes: string[]
): Promise<{ valid: boolean; remainingHashes: string[] }> {
  const normalized = inputCode.replace(/[\s-]/g, '').toUpperCase();
  if (normalized.length < 6) {
    return { valid: false, remainingHashes: hashedCodes };
  }
  for (let i = 0; i < hashedCodes.length; i++) {
    const matched = await verifyPassword(normalized, hashedCodes[i]);
    if (matched) {
      const remainingHashes = [...hashedCodes.slice(0, i), ...hashedCodes.slice(i + 1)];
      return { valid: true, remainingHashes };
    }
  }
  return { valid: false, remainingHashes: hashedCodes };
}

// --- HMAC-SHA256 Signed Tokens & Cookies ---

interface SignedTokenPayload {
  sub: string;
  stage: 'full' | 'mfa_pending' | 'mfa_setup';
  secretEnc?: string;
  iat: number;
  exp: number;
}

function signToken(
  stage: SignedTokenPayload['stage'],
  ttlSeconds: number,
  extra?: { secretEnc?: string }
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SignedTokenPayload = {
    sub: 'owner',
    stage,
    ...(extra ?? {}),
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${signature}`;
}

function verifySignedToken(
  token: string | undefined | null,
  expectedStage: SignedTokenPayload['stage']
): SignedTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getAuthSecret())
      .update(payloadB64)
      .digest('base64url');

    const sigBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SignedTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (payload.stage !== expectedStage) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createSessionToken(): string {
  return signToken('full', SESSION_TTL_SECONDS);
}

export function createMfaPendingToken(): string {
  return signToken('mfa_pending', PENDING_TTL_SECONDS);
}

export function createMfaSetupToken(secretEnc: string): string {
  return signToken('mfa_setup', PENDING_TTL_SECONDS, { secretEnc });
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function shouldUseSecureCookie(req: VercelRequest): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (proto === 'https') return true;
  if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') return true;
  return false;
}

function buildCookieString(
  req: VercelRequest,
  name: string,
  value: string,
  maxAge: number
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (shouldUseSecureCookie(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function appendSetCookie(res: VercelResponse, cookieStr: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setFullSessionCookie(req: VercelRequest, res: VercelResponse): void {
  const token = createSessionToken();
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, token, SESSION_TTL_SECONDS));
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, '', 0));
}

export function setMfaPendingCookie(req: VercelRequest, res: VercelResponse): void {
  const token = createMfaPendingToken();
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, token, PENDING_TTL_SECONDS));
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, '', 0));
}

export function setMfaSetupCookie(
  req: VercelRequest,
  res: VercelResponse,
  secretEnc: string
): void {
  const token = createMfaSetupToken(secretEnc);
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, token, PENDING_TTL_SECONDS));
}

export function clearAllAuthCookies(req: VercelRequest, res: VercelResponse): void {
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, '', 0));
}

export function isRequestAuthenticated(req: VercelRequest): boolean {
  const cookies = parseCookies(req.headers.cookie);
  return verifySignedToken(cookies[SESSION_COOKIE_NAME], 'full') !== null;
}

export function isMfaPending(req: VercelRequest): boolean {
  const cookies = parseCookies(req.headers.cookie);
  return verifySignedToken(cookies[MFA_PENDING_COOKIE_NAME], 'mfa_pending') !== null;
}

export function readPendingSetupSecretEnc(req: VercelRequest): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verifySignedToken(cookies[MFA_SETUP_COOKIE_NAME], 'mfa_setup');
  return payload?.secretEnc ?? null;
}

export function isAuthGateEnabled(): boolean {
  return process.env.ENABLE_AUTH === 'true';
}

export function requireAuth(req: VercelRequest, res: VercelResponse): boolean {
  if (!isAuthGateEnabled()) {
    return true;
  }
  if (!isRequestAuthenticated(req)) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบและยืนยัน MFA ก่อนดำเนินการ (Unauthorized)' });
    return false;
  }
  return true;
}

export interface AuthRecord {
  passwordHash: string;
  totpSecretEnc: string | null;
  totpEnabled: boolean;
  backupCodes: string[];
}

export async function getOrSeedAuthRecord(): Promise<AuthRecord | null> {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT password_hash, totp_secret_enc, totp_enabled, backup_codes
    FROM app_auth
    WHERE id = 'primary'
    LIMIT 1
  `;

  if (rows.length > 0 && typeof rows[0].password_hash === 'string') {
    const r = rows[0];
    return {
      passwordHash: r.password_hash,
      totpSecretEnc: r.totp_secret_enc ? String(r.totp_secret_enc) : null,
      totpEnabled: Boolean(r.totp_enabled),
      backupCodes: Array.isArray(r.backup_codes) ? r.backup_codes.map(String) : [],
    };
  }

  const initialPassword = process.env.INITIAL_APP_PASSWORD?.trim();
  if (initialPassword && initialPassword.length >= 8) {
    const hash = await hashPassword(initialPassword);
    await sql`
      INSERT INTO app_auth (id, password_hash, totp_enabled, backup_codes, updated_at)
      VALUES ('primary', ${hash}, FALSE, '[]'::jsonb, NOW())
      ON CONFLICT (id) DO NOTHING
    `;
    const seeded = await sql`
      SELECT password_hash, totp_secret_enc, totp_enabled, backup_codes
      FROM app_auth
      WHERE id = 'primary'
      LIMIT 1
    `;
    if (seeded.length > 0) {
      return {
        passwordHash: String(seeded[0].password_hash),
        totpSecretEnc: seeded[0].totp_secret_enc ? String(seeded[0].totp_secret_enc) : null,
        totpEnabled: Boolean(seeded[0].totp_enabled),
        backupCodes: Array.isArray(seeded[0].backup_codes)
          ? seeded[0].backup_codes.map(String)
          : [],
      };
    }
  }

  return null;
}
