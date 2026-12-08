import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isDatabaseConfigured } from '../_lib/db.js';
import {
  getOrSeedAuthRecord,
  setMfaPendingCookie,
  verifyPassword,
} from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  try {
    const { password } = (req.body ?? {}) as { password?: string };
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'กรุณากรอกรหัสผ่าน' });
    }

    const record = await getOrSeedAuthRecord();
    if (!record) {
      return res.status(400).json({ error: 'ยังไม่ได้ตั้งค่ารหัสผ่านเริ่มต้น', needsPasswordSetup: true });
    }

    const valid = await verifyPassword(password, record.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
    }

    // Issue MFA pending cookie — full session is only granted after TOTP verification
    setMfaPendingCookie(req, res);
    return res.status(200).json({
      ok: true,
      needsMfaSetup: !record.totpEnabled,
    });
  } catch (err) {
    console.error('Auth login error:', err);
    return res.status(500).json({ error: 'ไม่สามารถเข้าสู่ระบบได้' });
  }
}
