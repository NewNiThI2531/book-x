import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import {
  getOrSeedAuthRecord,
  hashPassword,
  requireAuth,
  setFullSessionCookie,
  verifyPassword,
} from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  if (!requireAuth(req, res)) return;

  try {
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
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'ไม่สามารถเปลี่ยนรหัสผ่านได้' });
  }
}
