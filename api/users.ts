import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDatabaseConfigured } from './_lib/db.js';
import {
  ADMIN_PERMISSIONS,
  ensureUsersMigrated,
  findUserById,
  findUserByUsername,
  hashPassword,
  normalizePermissions,
  requireUserAuth,
  toPublicUser,
  type PermissionKey,
  type UserPermissions,
  type UserRole,
} from './_lib/auth.js';
import { MAX_PASSWORD_LENGTH, sanitizeText } from './_lib/validation.js';

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

function violatesPermissionSubset(
  actorPerms: UserPermissions,
  requestedPerms: UserPermissions
): boolean {
  const keys = Object.keys(requestedPerms) as PermissionKey[];
  return keys.some((k) => requestedPerms[k] === true && actorPerms[k] !== true);
}

async function countEnabledAdmins(excludeUserId?: string): Promise<number> {
  const sql = getSql();
  const rows = excludeUserId
    ? await sql`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND is_enabled = TRUE AND id <> ${excludeUserId}`
    : await sql`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND is_enabled = TRUE`;
  return Number(rows[0]?.cnt ?? 0);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(400).json({ error: 'Demo Mode manages users in browser storage' });
  }

  try {
    await ensureUsersMigrated();
    const sql = getSql();

    // GET /api/users -> list all users
    if (req.method === 'GET') {
      const actor = await requireUserAuth(req, res, 'manageUsersView');
      if (!actor) return;

      const rows = await sql`
        SELECT id, username, display_name, role, is_enabled, totp_enabled, permissions, created_at, updated_at
        FROM users
        ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, created_at ASC
      `;

      const users = rows.map((r) => {
        const role: UserRole = r.role === 'admin' ? 'admin' : 'user';
        return {
          id: String(r.id),
          username: String(r.username),
          displayName: String(r.display_name || r.username),
          role,
          isEnabled: r.is_enabled !== false,
          totpEnabled: Boolean(r.totp_enabled),
          permissions: normalizePermissions(r.permissions, role),
          createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : new Date().toISOString(),
          updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        };
      });

      return res.status(200).json({ users });
    }

    // POST /api/users -> create new user
    if (req.method === 'POST') {
      const actor = await requireUserAuth(req, res, 'manageUsersCreate');
      if (!actor) return;

      const body = (req.body ?? {}) as {
        username?: string;
        displayName?: string;
        password?: string;
        role?: UserRole;
        isEnabled?: boolean;
        permissions?: Partial<UserPermissions>;
      };

      const cleanUsername = (body.username ?? '').trim();
      if (!USERNAME_RE.test(cleanUsername)) {
        return res.status(400).json({
          error: 'ชื่อผู้ใช้ต้องมี 3–32 ตัวอักษร (a-z, A-Z, 0-9, ., _, -)',
        });
      }
      if (
        !body.password ||
        typeof body.password !== 'string' ||
        body.password.length < 8 ||
        body.password.length > MAX_PASSWORD_LENGTH
      ) {
        return res.status(400).json({
          error: `รหัสผ่านเริ่มต้นต้องมี 8–${MAX_PASSWORD_LENGTH} ตัวอักษร`,
        });
      }

      const role: UserRole = body.role === 'admin' ? 'admin' : 'user';
      if (role === 'admin' && actor.role !== 'admin') {
        return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สร้างบัญชี Admin ได้' });
      }

      const isEnabled = body.isEnabled !== false;
      const permissions = normalizePermissions(body.permissions, role);
      if (actor.role !== 'admin' && violatesPermissionSubset(actor.permissions, permissions)) {
        return res.status(403).json({
          error: 'ไม่สามารถกำหนดสิทธิ์ที่สูงกว่าสิทธิ์ของบัญชีตนเองได้',
        });
      }

      const existing = await findUserByUsername(cleanUsername);
      if (existing) {
        return res.status(409).json({ error: `ชื่อผู้ใช้ "${cleanUsername}" มีอยู่ในระบบแล้ว` });
      }

      const displayName = sanitizeText(body.displayName, 80) || cleanUsername;
      const passwordHash = await hashPassword(body.password);
      const id = crypto.randomUUID();

      try {
        await sql`
          INSERT INTO users (
            id, username, display_name, role, password_hash, is_enabled,
            totp_enabled, backup_codes, permissions, created_at, updated_at
          )
          VALUES (
            ${id},
            ${cleanUsername},
            ${displayName},
            ${role},
            ${passwordHash},
            ${isEnabled},
            FALSE,
            '[]'::jsonb,
            ${JSON.stringify(permissions)}::jsonb,
            NOW(),
            NOW()
          )
        `;
      } catch (insertErr: unknown) {
        const code = (insertErr as { code?: string })?.code;
        if (code === '23505') {
          return res.status(409).json({ error: `ชื่อผู้ใช้ "${cleanUsername}" มีอยู่ในระบบแล้ว` });
        }
        throw insertErr;
      }

      const created = await findUserById(id);
      return res.status(201).json({ user: created ? toPublicUser(created) : null });
    }

    // PUT /api/users -> update user profile, enable/disable, permissions, password reset, MFA reset
    if (req.method === 'PUT') {
      const actor = await requireUserAuth(req, res, 'manageUsersEdit');
      if (!actor) return;

      const body = (req.body ?? {}) as {
        id?: string;
        displayName?: string;
        role?: UserRole;
        isEnabled?: boolean;
        permissions?: Partial<UserPermissions>;
        newPassword?: string;
        resetMfa?: boolean;
      };

      if (!body.id || typeof body.id !== 'string') {
        return res.status(400).json({ error: 'กรุณาระบุรหัสผู้ใช้ (id)' });
      }

      const target = await findUserById(body.id);
      if (!target) {
        return res.status(404).json({ error: 'ไม่พบผู้ใช้ที่ต้องการแก้ไข' });
      }

      // Privilege escalation guards for non-admin actors
      if (actor.role !== 'admin') {
        if (target.role === 'admin') {
          return res.status(403).json({
            error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่แก้ไขบัญชี Admin ได้',
          });
        }
        if (body.role === 'admin') {
          return res.status(403).json({
            error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่เลื่อนสิทธิ์เป็น Admin ได้',
          });
        }
        if (
          target.id === actor.id &&
          (body.role !== undefined || body.permissions !== undefined || body.isEnabled !== undefined)
        ) {
          return res.status(403).json({
            error: 'ไม่สามารถแก้ไขบทบาท สิทธิ์ หรือสถานะบัญชีของตนเองได้',
          });
        }
      }

      const nextRole: UserRole =
        body.role === 'admin' ? 'admin' : body.role === 'user' ? 'user' : target.role;
      const nextEnabled =
        typeof body.isEnabled === 'boolean' ? body.isEnabled : target.isEnabled;

      if (target.id === actor.id && !nextEnabled) {
        return res.status(400).json({ error: 'ไม่สามารถปิดการใช้งานบัญชีที่กำลังล็อกอินอยู่ได้' });
      }

      // Guard: never disable or demote the last enabled admin
      if (target.role === 'admin' && (nextRole !== 'admin' || !nextEnabled)) {
        const otherAdmins = await countEnabledAdmins(target.id);
        if (otherAdmins < 1) {
          return res.status(400).json({
            error: 'ไม่สามารถปิดการใช้งานหรือลดสิทธิ์ผู้ดูแลระบบคนสุดท้ายได้',
          });
        }
      }

      const nextDisplayName =
        typeof body.displayName === 'string' && body.displayName.trim()
          ? sanitizeText(body.displayName, 80)
          : target.displayName;

      const nextPermissions = body.permissions
        ? normalizePermissions(
            { ...target.permissions, ...body.permissions },
            nextRole === 'admin' && target.role !== 'admin' ? 'admin' : nextRole
          )
        : nextRole === 'admin' && target.role !== 'admin'
          ? { ...ADMIN_PERMISSIONS }
          : target.permissions;

      if (actor.role !== 'admin' && violatesPermissionSubset(actor.permissions, nextPermissions)) {
        return res.status(403).json({
          error: 'ไม่สามารถกำหนดสิทธิ์ที่สูงกว่าสิทธิ์ของบัญชีตนเองได้',
        });
      }

      let nextPasswordHash = target.passwordHash;
      let shouldBumpSession = false;
      if (body.newPassword !== undefined && body.newPassword !== '') {
        if (
          typeof body.newPassword !== 'string' ||
          body.newPassword.length < 8 ||
          body.newPassword.length > MAX_PASSWORD_LENGTH
        ) {
          return res.status(400).json({
            error: `รหัสผ่านใหม่ต้องมี 8–${MAX_PASSWORD_LENGTH} ตัวอักษร`,
          });
        }
        nextPasswordHash = await hashPassword(body.newPassword);
        shouldBumpSession = true;
      }

      if (body.resetMfa || !nextEnabled) {
        shouldBumpSession = true;
      }

      const nextTotpSecretEnc = body.resetMfa ? null : target.totpSecretEnc;
      const nextTotpEnabled = body.resetMfa ? false : target.totpEnabled;
      const nextBackupCodes = body.resetMfa ? [] : target.backupCodes;
      const nextSessionVersion = shouldBumpSession
        ? target.sessionVersion + 1
        : target.sessionVersion;

      await sql`
        UPDATE users
        SET display_name = ${nextDisplayName},
            role = ${nextRole},
            is_enabled = ${nextEnabled},
            permissions = ${JSON.stringify(nextPermissions)}::jsonb,
            password_hash = ${nextPasswordHash},
            totp_secret_enc = ${nextTotpSecretEnc},
            totp_enabled = ${nextTotpEnabled},
            backup_codes = ${JSON.stringify(nextBackupCodes)}::jsonb,
            session_version = ${nextSessionVersion},
            updated_at = NOW()
        WHERE id = ${target.id}
      `;

      const updated = await findUserById(target.id);
      return res.status(200).json({ user: updated ? toPublicUser(updated) : null });
    }

    // DELETE /api/users?id=... -> delete user
    if (req.method === 'DELETE') {
      const actor = await requireUserAuth(req, res, 'manageUsersDelete');
      if (!actor) return;

      const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
      const targetId = (rawId ?? '').trim();
      if (!targetId) {
        return res.status(400).json({ error: 'กรุณาระบุรหัสผู้ใช้ที่ต้องการลบ' });
      }
      if (targetId === actor.id) {
        return res.status(400).json({ error: 'ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้' });
      }

      const target = await findUserById(targetId);
      if (!target) {
        return res.status(404).json({ error: 'ไม่พบผู้ใช้ที่ต้องการลบ' });
      }

      if (target.role === 'admin' && actor.role !== 'admin') {
        return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ลบบัญชี Admin ได้' });
      }

      if (target.role === 'admin' && target.isEnabled) {
        const otherAdmins = await countEnabledAdmins(target.id);
        if (otherAdmins < 1) {
          return res.status(400).json({ error: 'ไม่สามารถลบผู้ดูแลระบบคนสุดท้ายได้' });
        }
      }

      await sql`DELETE FROM users WHERE id = ${target.id}`;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Users API error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการจัดการผู้ใช้' });
  }
}
