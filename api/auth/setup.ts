import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import {
  getOrSeedAuthRecord,
  hashPassword,
  setMfaPendingCookie,
} from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  try {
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

    // Grant pre-MFA pending cookie so the user proceeds to MFA TOTP setup
    setMfaPendingCookie(req, res);
    return res.status(201).json({ ok: true, needsMfaSetup: true });
  } catch (err) {
    console.error('Auth setup error:', err);
    return res.status(500).json({ error: 'ไม่สามารถตั้งรหัสผ่านเริ่มต้นได้' });
  }
}
