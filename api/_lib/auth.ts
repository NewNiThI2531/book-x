import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { ensureSchema, getSql } from './db.js';

export const SESSION_COOKIE_NAME = 'bookx_session';
export const MFA_PENDING_COOKIE_NAME = 'bookx_mfa_pending';
export const MFA_SETUP_COOKIE_NAME = 'bookx_mfa_setup';

export const DEFAULT_ADMIN_USERNAME = 'Administrator';

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const PENDING_TTL_SECONDS = 60 * 10; // 10 minutes
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

export type UserRole = 'admin' | 'user';

export interface UserPermissions {
  viewEquipment: boolean;
  viewSubscriptions: boolean;
  viewBills: boolean;
  createData: boolean;
  editData: boolean;
  deleteData: boolean;
  manageUsersView: boolean;
  manageUsersCreate: boolean;
  manageUsersEdit: boolean;
  manageUsersDelete: boolean;
  testLineNotify: boolean;
}

export type PermissionKey = keyof UserPermissions;

export const ADMIN_PERMISSIONS: UserPermissions = {
  viewEquipment: true,
  viewSubscriptions: true,
  viewBills: true,
  createData: true,
  editData: true,
  deleteData: true,
  manageUsersView: true,
  manageUsersCreate: true,
  manageUsersEdit: true,
  manageUsersDelete: true,
  testLineNotify: true,
};

export const DEFAULT_USER_PERMISSIONS: UserPermissions = {
  viewEquipment: true,
  viewSubscriptions: true,
  viewBills: true,
  createData: true,
  editData: true,
  deleteData: false,
  manageUsersView: false,
  manageUsersCreate: false,
  manageUsersEdit: false,
  manageUsersDelete: false,
  testLineNotify: false,
};

export function normalizePermissions(
  raw: unknown,
  role: UserRole = 'user'
): UserPermissions {
  const base = role === 'admin' ? ADMIN_PERMISSIONS : DEFAULT_USER_PERMISSIONS;
  if (!raw || typeof raw !== 'object') return { ...base };
  const obj = raw as Record<string, unknown>;
  const pick = (k: PermissionKey) =>
    typeof obj[k] === 'boolean' ? (obj[k] as boolean) : base[k];

  return {
    viewEquipment: pick('viewEquipment'),
    viewSubscriptions: pick('viewSubscriptions'),
    viewBills: pick('viewBills'),
    createData: pick('createData'),
    editData: pick('editData'),
    deleteData: pick('deleteData'),
    manageUsersView: pick('manageUsersView'),
    manageUsersCreate: pick('manageUsersCreate'),
    manageUsersEdit: pick('manageUsersEdit'),
    manageUsersDelete: pick('manageUsersDelete'),
    testLineNotify: pick('testLineNotify'),
  };
}

export interface DbUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  isEnabled: boolean;
  totpSecretEnc: string | null;
  totpEnabled: boolean;
  backupCodes: string[];
  permissions: UserPermissions;
  sessionVersion: number;
  createdAt: string;
  updatedAt: string;
}

export function toPublicUser(user: DbUser) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role,
    isEnabled: user.isEnabled,
    totpEnabled: user.totpEnabled,
    permissions: user.permissions,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function rowToDbUser(r: Record<string, unknown>): DbUser {
  const role: UserRole = r.role === 'admin' ? 'admin' : 'user';
  return {
    id: String(r.id),
    username: String(r.username),
    displayName: String(r.display_name || r.username || ''),
    role,
    passwordHash: String(r.password_hash),
    isEnabled: r.is_enabled !== false,
    totpSecretEnc: r.totp_secret_enc ? String(r.totp_secret_enc) : null,
    totpEnabled: Boolean(r.totp_enabled),
    backupCodes: Array.isArray(r.backup_codes) ? r.backup_codes.map(String) : [],
    permissions: normalizePermissions(r.permissions, role),
    sessionVersion: Number.isFinite(Number(r.session_version)) ? Number(r.session_version) : 1,
    createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function scryptAsync(value: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(value, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await scryptAsync(password, salt);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (password.length > 128) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = await scryptAsync(password, salt);

  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

// Constant-time dummy scrypt hash to prevent username enumeration via login latency
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_HASH_HEX = '00'.repeat(SCRYPT_KEYLEN);
export const DUMMY_PASSWORD_HASH = `${DUMMY_SALT}:${DUMMY_HASH_HEX}`;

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

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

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

export async function generateTotpSetup(label = 'BookX Ledger'): Promise<{
  secretBase32: string;
  otpauthUri: string;
  qrDataUrl: string;
}> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'BookX',
    label,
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
  sub: string; // userId (or legacy 'owner')
  stage: 'full' | 'mfa_pending' | 'mfa_setup';
  ver?: number;
  secretEnc?: string;
  iat: number;
  exp: number;
}

function signToken(
  userId: string,
  stage: SignedTokenPayload['stage'],
  ttlSeconds: number,
  extra?: { secretEnc?: string; ver?: number }
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SignedTokenPayload = {
    sub: userId,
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

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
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

export function setFullSessionCookie(
  req: VercelRequest,
  res: VercelResponse,
  userId: string,
  sessionVersion?: number
): void {
  const token = signToken(
    userId,
    'full',
    SESSION_TTL_SECONDS,
    sessionVersion !== undefined ? { ver: sessionVersion } : undefined
  );
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, token, SESSION_TTL_SECONDS));
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, '', 0));
}

export function setMfaPendingCookie(
  req: VercelRequest,
  res: VercelResponse,
  userId: string
): void {
  const token = signToken(userId, 'mfa_pending', PENDING_TTL_SECONDS);
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, token, PENDING_TTL_SECONDS));
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, '', 0));
}

export function setMfaSetupCookie(
  req: VercelRequest,
  res: VercelResponse,
  userId: string,
  secretEnc: string
): void {
  const token = signToken(userId, 'mfa_setup', PENDING_TTL_SECONDS, { secretEnc });
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, token, PENDING_TTL_SECONDS));
}

export function clearAllAuthCookies(req: VercelRequest, res: VercelResponse): void {
  appendSetCookie(res, buildCookieString(req, SESSION_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_PENDING_COOKIE_NAME, '', 0));
  appendSetCookie(res, buildCookieString(req, MFA_SETUP_COOKIE_NAME, '', 0));
}

export function readSessionToken(req: VercelRequest): SignedTokenPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  return verifySignedToken(cookies[SESSION_COOKIE_NAME], 'full');
}

export function readMfaPendingToken(req: VercelRequest): SignedTokenPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  return verifySignedToken(cookies[MFA_PENDING_COOKIE_NAME], 'mfa_pending');
}

export function readPendingSetupPayload(req: VercelRequest): { userId: string; secretEnc: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verifySignedToken(cookies[MFA_SETUP_COOKIE_NAME], 'mfa_setup');
  if (!payload || !payload.secretEnc) return null;
  return { userId: payload.sub, secretEnc: payload.secretEnc };
}

// --- User Store & Auto-Migration from Legacy app_auth ---

let usersMigratedReady = false;
let usersMigrationPromise: Promise<void> | null = null;

export async function ensureUsersMigrated(): Promise<void> {
  if (usersMigratedReady) return;
  if (usersMigrationPromise) return usersMigrationPromise;

  usersMigrationPromise = (async () => {
    await ensureSchema();
    const sql = getSql();
    const existingUsers = await sql`SELECT COUNT(*)::int AS cnt FROM users`;
    const count = Number(existingUsers[0]?.cnt ?? 0);
    if (count > 0) {
      // Fix earlier typo once on cold start if admin-primary was seeded as 'Administartor'
      await sql`
        UPDATE users
        SET username = ${DEFAULT_ADMIN_USERNAME},
            display_name = CASE WHEN display_name = 'Administartor' THEN ${DEFAULT_ADMIN_USERNAME} ELSE display_name END,
            updated_at = NOW()
        WHERE id = 'admin-primary' AND username = 'Administartor'
      `;
      usersMigratedReady = true;
      return;
    }

    // Migrate legacy app_auth ('primary') -> users ('Administrator')
    const legacy = await sql`
      SELECT password_hash, totp_secret_enc, totp_enabled, backup_codes
      FROM app_auth
      WHERE id = 'primary'
      LIMIT 1
    `;

    if (legacy.length > 0 && typeof legacy[0].password_hash === 'string') {
      const r = legacy[0];
      await sql`
        INSERT INTO users (
          id, username, display_name, role, password_hash, is_enabled,
          totp_secret_enc, totp_enabled, backup_codes, permissions, created_at, updated_at
        )
        VALUES (
          'admin-primary',
          ${DEFAULT_ADMIN_USERNAME},
          ${DEFAULT_ADMIN_USERNAME},
          'admin',
          ${String(r.password_hash)},
          TRUE,
          ${r.totp_secret_enc ? String(r.totp_secret_enc) : null},
          ${Boolean(r.totp_enabled)},
          ${JSON.stringify(Array.isArray(r.backup_codes) ? r.backup_codes : [])}::jsonb,
          ${JSON.stringify(ADMIN_PERMISSIONS)}::jsonb,
          NOW(),
          NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
      usersMigratedReady = true;
      return;
    }

    // Fallback: seed from INITIAL_APP_PASSWORD if configured
    const initialPassword = process.env.INITIAL_APP_PASSWORD?.trim();
    if (initialPassword && initialPassword.length >= 8) {
      const hash = await hashPassword(initialPassword);
      await sql`
        INSERT INTO users (
          id, username, display_name, role, password_hash, is_enabled,
          totp_enabled, backup_codes, permissions, created_at, updated_at
        )
        VALUES (
          'admin-primary',
          ${DEFAULT_ADMIN_USERNAME},
          ${DEFAULT_ADMIN_USERNAME},
          'admin',
          ${hash},
          TRUE,
          FALSE,
          '[]'::jsonb,
          ${JSON.stringify(ADMIN_PERMISSIONS)}::jsonb,
          NOW(),
          NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
      usersMigratedReady = true;
    }
  })().finally(() => {
    usersMigrationPromise = null;
  });

  return usersMigrationPromise;
}

export async function hasAnyUsers(): Promise<boolean> {
  await ensureUsersMigrated();
  const sql = getSql();
  const rows = await sql`SELECT id FROM users LIMIT 1`;
  return rows.length > 0;
}

export async function findUserById(id: string): Promise<DbUser | null> {
  await ensureUsersMigrated();
  const sql = getSql();
  const resolvedId = id === 'owner' ? 'admin-primary' : id;
  const rows = await sql`SELECT * FROM users WHERE id = ${resolvedId} LIMIT 1`;
  if (rows.length === 0) return null;
  return rowToDbUser(rows[0] as Record<string, unknown>);
}

export async function findUserByUsername(username: string): Promise<DbUser | null> {
  await ensureUsersMigrated();
  const sql = getSql();
  const clean = username.trim();
  if (!clean) return null;
  const rows = await sql`SELECT * FROM users WHERE LOWER(username) = LOWER(${clean}) LIMIT 1`;
  if (rows.length === 0) return null;
  return rowToDbUser(rows[0] as Record<string, unknown>);
}

export async function getSessionUser(req: VercelRequest): Promise<DbUser | null> {
  const payload = readSessionToken(req);
  if (!payload) return null;
  const user = await findUserById(payload.sub);
  if (!user || !user.isEnabled) return null;
  if (typeof payload.ver === 'number' && payload.ver !== user.sessionVersion) {
    return null;
  }
  return user;
}

export async function getMfaPendingUser(req: VercelRequest): Promise<DbUser | null> {
  const payload = readMfaPendingToken(req);
  if (!payload) return null;
  const user = await findUserById(payload.sub);
  if (!user || !user.isEnabled) return null;
  return user;
}

export async function requireUserAuth(
  req: VercelRequest,
  res: VercelResponse,
  requiredPermission?: PermissionKey
): Promise<DbUser | null> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const payload = readSessionToken(req);
  if (!payload) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (Unauthorized)' });
    return null;
  }

  const user = await findUserById(payload.sub);
  if (!user || (typeof payload.ver === 'number' && payload.ver !== user.sessionVersion)) {
    clearAllAuthCookies(req, res);
    res.status(401).json({ error: 'เซสชันหมดอายุหรือถูกยกเลิก กรุณาเข้าสู่ระบบใหม่' });
    return null;
  }

  if (!user.isEnabled) {
    clearAllAuthCookies(req, res);
    res.status(403).json({ error: 'บัญชีนี้ถูกปิดการใช้งานโดยผู้ดูแลระบบ' });
    return null;
  }

  if (requiredPermission && !user.permissions[requiredPermission]) {
    res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดำเนินการในส่วนนี้ (Forbidden)' });
    return null;
  }

  return user;
}
