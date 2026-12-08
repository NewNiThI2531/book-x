import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../../_lib/db.js';
import {
  decryptSecret,
  generateBackupCodes,
  isMfaPending,
  isRequestAuthenticated,
  readPendingSetupSecretEnc,
  setFullSessionCookie,
  verifyTotpCode,
} from '../../_lib/auth.js';

/**
 * Verifies the 6-digit TOTP code against the pending setup secret,
 * stores the AES-256-GCM encrypted TOTP secret + scrypt-hashed one-time backup codes in Neon,
 * and upgrades the cookie to a full authenticated session.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  if (!isRequestAuthenticated(req) && !isMfaPending(req)) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (Unauthorized)' });
  }

  try {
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
    return res.status(200).json({
      ok: true,
      backupCodes: plainCodes,
    });
  } catch (err) {
    console.error('MFA verify error:', err);
    return res.status(500).json({ error: 'ไม่สามารถยืนยันการตั้งค่า MFA ได้' });
  }
}
