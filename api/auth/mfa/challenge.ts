import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../../_lib/db.js';
import {
  consumeBackupCode,
  decryptSecret,
  getOrSeedAuthRecord,
  isMfaPending,
  setFullSessionCookie,
  verifyTotpCode,
} from '../../_lib/auth.js';

/**
 * Verifies a 6-digit TOTP code (or a one-time backup recovery code) after password login,
 * then issues the full HttpOnly signed session cookie.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  if (!isMfaPending(req)) {
    return res.status(401).json({ error: 'กรุณากรอกรหัสผ่านก่อนยืนยัน MFA' });
  }

  try {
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
  } catch (err) {
    console.error('MFA challenge error:', err);
    return res.status(500).json({ error: 'ไม่สามารถยืนยันรหัส MFA ได้' });
  }
}
