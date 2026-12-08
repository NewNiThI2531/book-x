import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isDatabaseConfigured } from '../../_lib/db.js';
import {
  encryptSecret,
  generateTotpSetup,
  getOrSeedAuthRecord,
  isMfaPending,
  isRequestAuthenticated,
  setMfaSetupCookie,
  verifyPassword,
} from '../../_lib/auth.js';

/**
 * Generates a fresh TOTP secret + QR code for initial MFA setup (during mfa_pending when not yet enabled)
 * OR for resetting MFA from Security Settings (requires full session + currentPassword confirmation).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  try {
    const record = await getOrSeedAuthRecord();
    if (!record) {
      return res.status(400).json({ error: 'กรุณาตั้งค่ารหัสผ่านก่อนตั้งค่า MFA' });
    }

    const fullAuth = isRequestAuthenticated(req);
    const pendingAuth = isMfaPending(req);

    if (!fullAuth && !pendingAuth) {
      return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (Unauthorized)' });
    }

    // If MFA is already enabled, only a fully authenticated user who confirms their password may reset it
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
  } catch (err) {
    console.error('MFA setup error:', err);
    return res.status(500).json({ error: 'ไม่สามารถสร้างรหัส MFA ได้' });
  }
}
