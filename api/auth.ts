import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDatabaseConfigured } from './_lib/db.js';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ADMIN_USERNAME,
  DUMMY_PASSWORD_HASH,
  clearAllAuthCookies,
  consumeBackupCode,
  decryptSecret,
  encryptSecret,
  findUserById,
  findUserByUsername,
  generateBackupCodes,
  generateTotpSetup,
  getMfaPendingUser,
  getSessionUser,
  hasAnyUsers,
  hashPassword,
  readPendingSetupPayload,
  requireUserAuth,
  setFullSessionCookie,
  setMfaPendingCookie,
  setMfaSetupCookie,
  toPublicUser,
  verifyPassword,
  verifyTotpCode,
} from './_lib/auth.js';
import {
  MAX_PASSWORD_LENGTH,
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  recordFailedAttempt,
} from './_lib/validation.js';

function resolveAuthRoute(req: VercelRequest): string {
  const qRoute = Array.isArray(req.query.route) ? req.query.route[0] : req.query.route;
  if (qRoute && typeof qRoute === 'string') {
    return qRoute.replace(/^\/+|\/+$/g, '');
  }
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  return pathname.replace(/^\/api\/auth\/?/, '').replace(/\/+$/, '');
}

async function handleStatus(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

  if (!isDatabaseConfigured()) {
    return res.status(200).json({
      mode: 'demo',
      authenticated: false,
      needsPasswordSetup: false,
      needsMfaSetup: false,
      mfaPending: false,
      mfaOptionalPrompt: false,
      cloudinaryConfigured: false,
      lineConfigured: false,
      user: null,
    });
  }

  const cloudinaryConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
  const lineConfigured = Boolean(
    process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() && process.env.LINE_TARGET_ID?.trim()
  );

  const anyUsers = await hasAnyUsers();
  const sessionUser = await getSessionUser(req);
  const pendingUser = sessionUser ? null : await getMfaPendingUser(req);

  return res.status(200).json({
    mode: 'postgres',
    authenticated: Boolean(sessionUser),
    needsPasswordSetup: !anyUsers,
    needsMfaSetup: Boolean(pendingUser && !pendingUser.totpEnabled),
    mfaPending: Boolean(pendingUser),
    mfaOptionalPrompt: Boolean(pendingUser && !pendingUser.totpEnabled),
    cloudinaryConfigured,
    lineConfigured,
    user: sessionUser ? toPublicUser(sessionUser) : pendingUser ? toPublicUser(pendingUser) : null,
  });
}

async function handleSetup(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'โหมด Demo จัดการรหัสผ่านในเบราว์เซอร์โดยตรง' });
  }

  const anyUsers = await hasAnyUsers();
  if (anyUsers) {
    return res.status(409).json({ error: 'ระบบถูกตั้งค่าบัญชีผู้ดูแลแล้ว กรุณาเข้าสู่ระบบตามปกติ' });
  }

  const { password, username } = (req.body ?? {}) as { password?: string; username?: string };
  if (
    !password ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return res.status(400).json({ error: `รหัสผ่านต้องมี 8–${MAX_PASSWORD_LENGTH} ตัวอักษร` });
  }

  const adminUsername = (username?.trim() || DEFAULT_ADMIN_USERNAME).slice(0, 32);
  const passwordHash = await hashPassword(password);
  const sql = getSql();
  const inserted = await sql`
    INSERT INTO users (
      id, username, display_name, role, password_hash, is_enabled,
      totp_enabled, backup_codes, permissions, created_at, updated_at
    )
    VALUES (
      'admin-primary',
      ${adminUsername},
      ${adminUsername},
      'admin',
      ${passwordHash},
      TRUE,
      FALSE,
      '[]'::jsonb,
      ${JSON.stringify(ADMIN_PERMISSIONS)}::jsonb,
      NOW(),
      NOW()
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id
  `;

  if (inserted.length === 0) {
    return res.status(409).json({ error: 'ระบบถูกตั้งค่าบัญชีผู้ดูแลแล้ว กรุณาเข้าสู่ระบบตามปกติ' });
  }

  setMfaPendingCookie(req, res, 'admin-primary');
  return res.status(200).json({ ok: true, needsMfaSetup: true });
}

async function handleLogin(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'DATABASE_URL is not configured (Demo Mode)' });
  }

  const { username, password } = (req.body ?? {}) as { username?: string; password?: string };
  if (!username || typeof username !== 'string' || !username.trim()) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้ (Username)' });
  }
  if (!password || typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านให้ถูกต้อง' });
  }

  const rateKey = `login:${getClientIp(req)}:${username.trim().toLowerCase().slice(0, 32)}`;
  const rate = await checkRateLimit(rateKey, 8, 15 * 60);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    return res.status(429).json({
      error: `ลองเข้าสู่ระบบผิดเกินกำหนด กรุณารออีก ${Math.ceil(rate.retryAfterSeconds / 60)} นาที`,
    });
  }

  const user = await findUserByUsername(username);
  // Constant-time password check even when user does not exist to prevent enumeration
  const valid = await verifyPassword(password, user ? user.passwordHash : DUMMY_PASSWORD_HASH);
  if (!user || !valid) {
    await recordFailedAttempt(rateKey, 15 * 60);
    return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
  }

  if (!user.isEnabled) {
    return res.status(403).json({ error: 'บัญชีนี้ถูกปิดการใช้งานโดยผู้ดูแลระบบ' });
  }

  await clearRateLimit(rateKey);
  setMfaPendingCookie(req, res, user.id);
  return res.status(200).json({
    ok: true,
    mfaRequired: user.totpEnabled,
    needsMfaSetup: !user.totpEnabled,
  });
}

async function handleSkipMfa(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'Demo Mode' });
  }

  const pendingUser = await getMfaPendingUser(req);
  if (!pendingUser) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่านก่อน' });
  }
  if (pendingUser.totpEnabled) {
    return res.status(403).json({ error: 'บัญชีนี้เปิดใช้งาน MFA อยู่ ไม่สามารถข้ามขั้นตอนนี้ได้' });
  }

  setFullSessionCookie(req, res, pendingUser.id, pendingUser.sessionVersion);
  return res.status(200).json({ ok: true, user: toPublicUser(pendingUser) });
}

async function handleLogout(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  clearAllAuthCookies(req, res);
  return res.status(200).json({ ok: true });
}

async function handleChangePassword(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const user = await requireUserAuth(req, res);
  if (!user) return;

  const { currentPassword, newPassword } = (req.body ?? {}) as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านเดิมและรหัสผ่านใหม่' });
  }
  if (
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > MAX_PASSWORD_LENGTH
  ) {
    return res.status(400).json({ error: `รหัสผ่านใหม่ต้องมี 8–${MAX_PASSWORD_LENGTH} ตัวอักษร` });
  }

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
  }

  const nextHash = await hashPassword(newPassword);
  const nextSessionVersion = user.sessionVersion + 1;
  const sql = getSql();
  await sql`
    UPDATE users
    SET password_hash = ${nextHash},
        session_version = ${nextSessionVersion},
        updated_at = NOW()
    WHERE id = ${user.id}
  `;

  // Refresh caller's session cookie while revoking all other older sessions
  setFullSessionCookie(req, res, user.id, nextSessionVersion);
  return res.status(200).json({ ok: true });
}

async function handleMfaSetup(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'Demo Mode' });
  }

  const sessionUser = await getSessionUser(req);
  const pendingUser = sessionUser ? null : await getMfaPendingUser(req);
  const targetUser = sessionUser ?? pendingUser;

  if (!targetUser) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนตั้งค่า MFA' });
  }

  // If user already has MFA enabled, require current password to reset it
  if (targetUser.totpEnabled) {
    if (!sessionUser) {
      return res.status(403).json({ error: 'กรุณายืนยัน MFA ปัจจุบันก่อนรีเซ็ต MFA' });
    }
    const { currentPassword } = (req.body ?? {}) as { currentPassword?: string };
    if (!currentPassword) {
      return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านปัจจุบันเพื่อยืนยันการรีเซ็ต MFA' });
    }
    const valid = await verifyPassword(currentPassword, targetUser.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
    }
  }

  const setup = await generateTotpSetup(`BookX (${targetUser.username})`);
  const secretEnc = encryptSecret(setup.secretBase32);
  setMfaSetupCookie(req, res, targetUser.id, secretEnc);

  return res.status(200).json({
    secret: setup.secretBase32,
    otpauthUri: setup.otpauthUri,
    qrDataUrl: setup.qrDataUrl,
  });
}

async function handleMfaVerifySetup(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'Demo Mode' });
  }

  const sessionUser = await getSessionUser(req);
  const pendingUser = sessionUser ? null : await getMfaPendingUser(req);
  const targetUser = sessionUser ?? pendingUser;
  if (!targetUser) {
    return res.status(401).json({ error: 'เซสชันตั้งค่า MFA หมดอายุ กรุณาเข้าสู่ระบบใหม่' });
  }

  const setupPayload = readPendingSetupPayload(req);
  if (!setupPayload || setupPayload.userId !== targetUser.id) {
    return res.status(400).json({ error: 'ไม่พบข้อมูลการตั้งค่า MFA กรุณาสร้าง QR Code ใหม่' });
  }

  const { code } = (req.body ?? {}) as { code?: string };
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัส OTP 6 หลัก' });
  }

  const secretBase32 = decryptSecret(setupPayload.secretEnc);
  if (!verifyTotpCode(secretBase32, code)) {
    return res.status(401).json({ error: 'รหัส OTP 6 หลักไม่ถูกต้อง กรุณาลองใหม่' });
  }

  const { plainCodes, hashedCodes } = await generateBackupCodes(8);
  const nextSessionVersion = targetUser.sessionVersion + 1;
  const sql = getSql();
  await sql`
    UPDATE users
    SET totp_secret_enc = ${setupPayload.secretEnc},
        totp_enabled = TRUE,
        backup_codes = ${JSON.stringify(hashedCodes)}::jsonb,
        session_version = ${nextSessionVersion},
        updated_at = NOW()
    WHERE id = ${targetUser.id}
  `;

  setFullSessionCookie(req, res, targetUser.id, nextSessionVersion);
  return res.status(200).json({ ok: true, backupCodes: plainCodes });
}

async function handleMfaVerify(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'Demo Mode' });
  }

  const pendingUser = await getMfaPendingUser(req);
  if (!pendingUser) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่านก่อน' });
  }

  if (!pendingUser.totpEnabled || !pendingUser.totpSecretEnc) {
    return res.status(400).json({ error: 'บัญชีนี้ยังไม่ได้เปิดใช้งาน MFA' });
  }

  const mfaRateKey = `mfa:${pendingUser.id}`;
  const mfaRate = await checkRateLimit(mfaRateKey, 6, 10 * 60);
  if (!mfaRate.allowed) {
    clearAllAuthCookies(req, res);
    res.setHeader('Retry-After', String(mfaRate.retryAfterSeconds));
    return res.status(429).json({
      error: 'กรอกรหัสยืนยันผิดเกินกำหนด กรุณาเข้าสู่ระบบใหม่อีกครั้ง',
    });
  }

  const { code, useBackupCode } = (req.body ?? {}) as { code?: string; useBackupCode?: boolean };
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัสยืนยันตัวตน' });
  }

  if (useBackupCode) {
    const result = await consumeBackupCode(code, pendingUser.backupCodes);
    if (!result.valid) {
      await recordFailedAttempt(mfaRateKey, 10 * 60);
      return res.status(401).json({ error: 'รหัสกู้คืนไม่ถูกต้องหรือถูกใช้งานไปแล้ว' });
    }
    await clearRateLimit(mfaRateKey);
    const sql = getSql();
    await sql`
      UPDATE users
      SET backup_codes = ${JSON.stringify(result.remainingHashes)}::jsonb,
          updated_at = NOW()
      WHERE id = ${pendingUser.id}
    `;
    setFullSessionCookie(req, res, pendingUser.id, pendingUser.sessionVersion);
    return res.status(200).json({ ok: true, remainingBackupCodes: result.remainingHashes.length });
  }

  const secretBase32 = decryptSecret(pendingUser.totpSecretEnc);
  if (!verifyTotpCode(secretBase32, code)) {
    const attempts = await recordFailedAttempt(mfaRateKey, 10 * 60);
    if (attempts >= 6) {
      clearAllAuthCookies(req, res);
    }
    return res.status(401).json({ error: 'รหัส OTP 6 หลักไม่ถูกต้อง กรุณาลองใหม่' });
  }

  await clearRateLimit(mfaRateKey);
  setFullSessionCookie(req, res, pendingUser.id, pendingUser.sessionVersion);
  const refreshed = await findUserById(pendingUser.id);
  return res.status(200).json({ ok: true, user: refreshed ? toPublicUser(refreshed) : null });
}

async function handleMfaDisable(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const user = await requireUserAuth(req, res);
  if (!user) return;

  const { currentPassword } = (req.body ?? {}) as { currentPassword?: string };
  if (!currentPassword) {
    return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านปัจจุบันเพื่อปิดการใช้งาน MFA' });
  }
  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
  }

  const nextSessionVersion = user.sessionVersion + 1;
  const sql = getSql();
  await sql`
    UPDATE users
    SET totp_secret_enc = NULL,
        totp_enabled = FALSE,
        backup_codes = '[]'::jsonb,
        session_version = ${nextSessionVersion},
        updated_at = NOW()
    WHERE id = ${user.id}
  `;

  setFullSessionCookie(req, res, user.id, nextSessionVersion);
  return res.status(200).json({ ok: true });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const route = resolveAuthRoute(req);
  try {
    switch (route) {
      case 'status':
        return await handleStatus(req, res);
      case 'setup':
        return await handleSetup(req, res);
      case 'login':
        return await handleLogin(req, res);
      case 'skip-mfa':
        return await handleSkipMfa(req, res);
      case 'logout':
        return await handleLogout(req, res);
      case 'change-password':
        return await handleChangePassword(req, res);
      case 'mfa/setup':
        return await handleMfaSetup(req, res);
      case 'mfa/verify':
      case 'mfa/verify-setup':
        return await handleMfaVerifySetup(req, res);
      case 'mfa/challenge':
        return await handleMfaVerify(req, res);
      case 'mfa/disable':
        return await handleMfaDisable(req, res);
      default:
        return res.status(404).json({ error: `Unknown auth route: ${route}` });
    }
  } catch (err) {
    console.error(`Auth API error (${route}):`, err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบยืนยันตัวตน' });
  }
}
