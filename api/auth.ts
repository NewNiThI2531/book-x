import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from './_lib/db.js';
import {
  clearAllAuthCookies,
  consumeBackupCode,
  decryptSecret,
  encryptSecret,
  generateBackupCodes,
  generateTotpSetup,
  getOrSeedAuthRecord,
  hashPassword,
  isMfaPending,
  isRequestAuthenticated,
  readPendingSetupSecretEnc,
  requireAuth,
  setFullSessionCookie,
  setMfaPendingCookie,
  setMfaSetupCookie,
  verifyPassword,
  verifyTotpCode,
} from './_lib/auth.js';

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
      cloudinaryConfigured: false,
      lineConfigured: false,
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

  const record = await getOrSeedAuthRecord();
  const authenticated = isRequestAuthenticated(req);
  const mfaPending = !authenticated && isMfaPending(req);

  return res.status(200).json({
    mode: 'postgres',
    authenticated,
    needsPasswordSetup: !record,
    needsMfaSetup: record ? !record.totpEnabled : true,
    mfaPending,
    cloudinaryConfigured,
    lineConfigured,
  });
}

async function handleSetup(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  const existing = await getOrSeedAuthRecord();
  if (existing) {
    return res.status(409).json({ error: 'ระบบตั้งรหัสผ่านไว้แล้ว กรุณาเข้าสู่ระบบ' });
  }

  const { password } = (req.body ?? {}) as { password?: string };
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร' });
  }

  await ensureSchema();
  const sql = getSql();
  const hash = await hashPassword(password);
  await sql`
    INSERT INTO app_auth (id, password_hash, totp_enabled, backup_codes, updated_at)
    VALUES ('primary', ${hash}, FALSE, '[]'::jsonb, NOW())
    ON CONFLICT (id) DO NOTHING
  `;

  setMfaPendingCookie(req, res);
  return res.status(201).json({ ok: true, needsMfaSetup: true });
}

async function handleLogin(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  const { password } = (req.body ?? {}) as { password?: string };
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัสผ่าน' });
  }

  const record = await getOrSeedAuthRecord();
  if (!record) {
    return res
      .status(400)
      .json({ error: 'ยังไม่ได้ตั้งค่ารหัสผ่านเริ่มต้น', needsPasswordSetup: true });
  }

  const valid = await verifyPassword(password, record.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  }

  setMfaPendingCookie(req, res);
  return res.status(200).json({ ok: true, needsMfaSetup: !record.totpEnabled });
}

function handleLogout(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  clearAllAuthCookies(req, res);
  return res.status(200).json({ ok: true });
}

async function handleChangePassword(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }
  if (!requireAuth(req, res)) return;

  const { oldPassword, newPassword } = (req.body ?? {}) as {
    oldPassword?: string;
    newPassword?: string;
  };
  if (!oldPassword || typeof oldPassword !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านเดิม' });
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' });
  }

  const record = await getOrSeedAuthRecord();
  if (!record) {
    return res.status(400).json({ error: 'ไม่พบข้อมูลรหัสผ่านในระบบ' });
  }

  const valid = await verifyPassword(oldPassword, record.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
  }

  const freshHash = await hashPassword(newPassword);
  await ensureSchema();
  const sql = getSql();
  await sql`
    UPDATE app_auth
    SET password_hash = ${freshHash}, updated_at = NOW()
    WHERE id = 'primary'
  `;

  setFullSessionCookie(req, res);
  return res.status(200).json({ ok: true });
}

async function handleMfaSetup(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  const record = await getOrSeedAuthRecord();
  if (!record) {
    return res.status(400).json({ error: 'กรุณาตั้งค่ารหัสผ่านก่อนตั้งค่า MFA' });
  }

  const fullAuth = isRequestAuthenticated(req);
  const pendingAuth = isMfaPending(req);
  if (!fullAuth && !pendingAuth) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (Unauthorized)' });
  }

  if (record.totpEnabled) {
    if (!fullAuth) {
      return res.status(401).json({ error: 'MFA เปิดใช้งานอยู่แล้ว กรุณายืนยันรหัส OTP' });
    }
    const { currentPassword } = (req.body ?? {}) as { currentPassword?: string };
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'กรุณากรอกรหัสผ่านปัจจุบันเพื่อรีเซ็ต MFA' });
    }
    const validPass = await verifyPassword(currentPassword, record.passwordHash);
    if (!validPass) {
      return res.status(401).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
    }
  }

  const setup = await generateTotpSetup();
  const secretEnc = encryptSecret(setup.secretBase32);
  setMfaSetupCookie(req, res, secretEnc);

  return res.status(200).json({
    secret: setup.secretBase32,
    otpauthUri: setup.otpauthUri,
    qrDataUrl: setup.qrDataUrl,
  });
}

async function handleMfaVerify(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }
  if (!isRequestAuthenticated(req) && !isMfaPending(req)) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (Unauthorized)' });
  }

  const secretEnc = readPendingSetupSecretEnc(req);
  if (!secretEnc) {
    return res.status(400).json({ error: 'เซสชันการตั้งค่า MFA หมดอายุ กรุณาสร้าง QR Code ใหม่' });
  }

  const { code } = (req.body ?? {}) as { code?: string };
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัส OTP 6 หลัก' });
  }

  const secretBase32 = decryptSecret(secretEnc);
  if (!verifyTotpCode(secretBase32, code)) {
    return res.status(401).json({ error: 'รหัส OTP 6 หลักไม่ถูกต้อง กรุณาลองใหม่' });
  }

  const { plainCodes, hashedCodes } = await generateBackupCodes(8);
  await ensureSchema();
  const sql = getSql();
  await sql`
    UPDATE app_auth
    SET
      totp_secret_enc = ${secretEnc},
      totp_enabled = TRUE,
      backup_codes = ${JSON.stringify(hashedCodes)}::jsonb,
      updated_at = NOW()
    WHERE id = 'primary'
  `;

  setFullSessionCookie(req, res);
  return res.status(200).json({ ok: true, backupCodes: plainCodes });
}

async function handleMfaChallenge(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }
  if (!isMfaPending(req)) {
    return res.status(401).json({ error: 'กรุณากรอกรหัสผ่านก่อนยืนยัน MFA' });
  }

  const { code, useBackupCode } = (req.body ?? {}) as {
    code?: string;
    useBackupCode?: boolean;
  };
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'กรุณากรอกรหัสยืนยัน' });
  }

  const record = await getOrSeedAuthRecord();
  if (!record || !record.totpEnabled || !record.totpSecretEnc) {
    return res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า MFA TOTP', needsMfaSetup: true });
  }

  if (useBackupCode) {
    const result = await consumeBackupCode(code, record.backupCodes);
    if (!result.valid) {
      return res.status(401).json({ error: 'รหัสกู้คืน (Backup Code) ไม่ถูกต้องหรือถูกใช้ไปแล้ว' });
    }
    await ensureSchema();
    const sql = getSql();
    await sql`
      UPDATE app_auth
      SET backup_codes = ${JSON.stringify(result.remainingHashes)}::jsonb, updated_at = NOW()
      WHERE id = 'primary'
    `;
    setFullSessionCookie(req, res);
    return res.status(200).json({
      ok: true,
      remainingBackupCodes: result.remainingHashes.length,
    });
  }

  const secretBase32 = decryptSecret(record.totpSecretEnc);
  if (!verifyTotpCode(secretBase32, code)) {
    return res.status(401).json({ error: 'รหัส OTP 6 หลักไม่ถูกต้อง' });
  }

  setFullSessionCookie(req, res);
  return res.status(200).json({ ok: true });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const route = resolveAuthRoute(req);

  try {
    switch (route) {
      case 'status':
        return await handleStatus(req, res);
      case 'setup':
        return await handleSetup(req, res);
      case 'login':
        return await handleLogin(req, res);
      case 'logout':
        return handleLogout(req, res);
      case 'change-password':
        return await handleChangePassword(req, res);
      case 'mfa/setup':
        return await handleMfaSetup(req, res);
      case 'mfa/verify':
        return await handleMfaVerify(req, res);
      case 'mfa/challenge':
        return await handleMfaChallenge(req, res);
      default:
        return res.status(404).json({ error: 'Auth endpoint not found' });
    }
  } catch (err) {
    console.error(`Auth [${route}] error:`, err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์' });
  }
}
